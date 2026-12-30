/**
 * Pure phase-synced waveform generators (ECG, Arterial Line, SpO2 Pleth, Capnogram).
 * Evaluated deterministically at 200 Hz (2 sub-step samples per 0.01 s physics step).
 */

import { CV_CONSTANTS } from '../../data/physiology';
import { computeBreathTiming } from '../respiratory/respiratory';
import type { SimState, WaveformSample } from '../types';
import { clamp } from '../utils';

function gaussian(x: number, center: number, width: number, amp: number): number {
  const z = (x - center) / width;
  return amp * Math.exp(-0.5 * z * z);
}

/**
 * Lead II ECG morphology (mV) as a function of cardiac phase [0, 1).
 */
function sampleEcgMv(phase: number): number {
  const p = gaussian(phase, 0.14, 0.028, 0.14);
  const q = gaussian(phase, 0.265, 0.009, -0.14);
  const r = gaussian(phase, 0.285, 0.011, 1.15);
  const s = gaussian(phase, 0.308, 0.010, -0.26);
  const t = gaussian(phase, 0.56, 0.048, 0.28);
  return p + q + r + s + t;
}

/**
 * Arterial pressure waveform (mmHg) scaled to live SBP/DBP.
 * Dicrotic notch depth and diastolic runoff reflect SVR and contractility.
 */
function sampleArtMmHg(
  phase: number,
  sbp: number,
  dbp: number,
  svrDynSecPerCm5: number,
  contractility: number
): number {
  const pp = Math.max(5, sbp - dbp);
  const svrNorm = clamp(svrDynSecPerCm5 / CV_CONSTANTS.baselineSvrDynSecPerCm5, 0.5, 2.0);
  const upstrokeSharpness = clamp(contractility, 0.5, 1.6);

  // Align arterial systolic upstroke slightly after QRS (~0.35 phase)
  const p = (phase - 0.34 + 1) % 1;
  let norm: number;

  const tPeak = clamp(0.11 / Math.sqrt(upstrokeSharpness), 0.075, 0.15);
  const tNotch = 0.28;

  if (p < tPeak) {
    // Smooth fast systolic upstroke
    const u = p / tPeak;
    norm = Math.sin(u * Math.PI * 0.5);
  } else if (p < tNotch) {
    // Systolic downstroke to dicrotic notch
    const u = (p - tPeak) / (tNotch - tPeak);
    const notchHeight = clamp(0.32 + 0.09 * (svrNorm - 1), 0.22, 0.52);
    norm = 1 - (1 - notchHeight) * Math.pow(u, 1.25);
  } else {
    // Dicrotic wave bump + exponential diastolic runoff (slower decay when SVR is high)
    const u = (p - tNotch) / (1 - tNotch);
    const notchHeight = clamp(0.32 + 0.09 * (svrNorm - 1), 0.22, 0.52);
    const decayRate = clamp(2.1 / Math.sqrt(svrNorm), 1.3, 3.0);
    const baseDecay = notchHeight * Math.exp(-decayRate * u);
    const dicroticWave = gaussian(u, 0.07, 0.035, 0.11 * clamp(svrNorm, 0.6, 1.4));
    // Smoothly connect back to 0 at end of cycle
    const endBlend = Math.pow(u, 3);
    norm = Math.max(0, (baseDecay + dicroticWave) * (1 - 0.18 * endBlend));
  }

  return dbp + pp * clamp(norm, 0, 1.05);
}

/**
 * SpO2 photoplethysmogram (normalized 0..1) phase-delayed behind arterial pulse.
 */
function samplePlethNorm(
  phase: number,
  pulsePressureMmHg: number,
  svrDynSecPerCm5: number
): number {
  const delayPhase = 0.14; // Peripheral transit delay behind ECG/Art
  const p = (phase - 0.34 - delayPhase + 2) % 1;
  const perfusionAmp = clamp(pulsePressureMmHg / 42, 0.25, 1.25);
  const vasoconstDamp = clamp(CV_CONSTANTS.baselineSvrDynSecPerCm5 / svrDynSecPerCm5, 0.55, 1.2);
  const amp = clamp(perfusionAmp * (0.65 + 0.35 * vasoconstDamp), 0.2, 1.2);

  let wave: number;
  if (p < 0.17) {
    const u = p / 0.17;
    wave = Math.pow(Math.sin(u * Math.PI * 0.5), 1.4);
  } else if (p < 0.38) {
    const u = (p - 0.17) / 0.21;
    wave = 1 - 0.58 * u;
  } else {
    const u = (p - 0.38) / 0.62;
    const dicrotic = gaussian(u, 0.12, 0.08, 0.16);
    wave = 0.42 * Math.exp(-3.1 * u) + dicrotic;
  }

  return clamp(wave * amp, 0, 1.25);
}

/**
 * Single-compartment time-capnogram (mmHg) synced to ventilator breath phase.
 * Zero during inspiration, rapid Phase II rise on expiration, slight Phase III slope.
 */
function sampleCapnoMmHg(
  breathTimeSec: number,
  tiSec: number,
  teSec: number,
  etCO2MmHg: number
): number {
  const delaySec = Math.min(0.18, teSec * 0.08);
  const inspEnd = tiSec + delaySec;

  if (breathTimeSec < tiSec) {
    // Phase 0 fall during start of inspiration
    if (breathTimeSec < 0.14) {
      const u = breathTimeSec / 0.14;
      return etCO2MmHg * (1 - Math.sin(u * Math.PI * 0.5));
    }
    return 0;
  }

  if (breathTimeSec < inspEnd) {
    return 0;
  }

  const tExp = breathTimeSec - inspEnd;
  const effTe = Math.max(0.2, teSec - delaySec);
  const phase2Dur = Math.min(0.32, effTe * 0.18);

  if (tExp < phase2Dur) {
    // Rapid S-shaped Phase II upstroke
    const u = tExp / phase2Dur;
    const s = u * u * (3 - 2 * u);
    return etCO2MmHg * 0.91 * s;
  }

  // Simplified gentle Phase III alveolar plateau (no true bronchospasm upslope)
  const u = clamp((tExp - phase2Dur) / Math.max(0.1, effTe - phase2Dur), 0, 1);
  return etCO2MmHg * (0.91 + 0.09 * u);
}

/**
 * Evaluates a waveform sample at a deterministic sub-step offset (0 <= subOffsetSec < DT_SEC).
 */
export function evaluateWaveformSample(
  state: SimState,
  subOffsetSec: number
): WaveformSample {
  const cv = state.cardiovascular;
  const resp = state.respiratory;
  const timing = computeBreathTiming(state.vent);

  const subCardiacPhase =
    (cv.cardiacPhase01 + (cv.heartRateBpm / 60) * subOffsetSec) % 1;
  const subBreathTime =
    (resp.breathTimeSec + subOffsetSec) % Math.max(0.1, timing.tTotalSec);

  return {
    ecgMv: sampleEcgMv(subCardiacPhase),
    artMmHg: sampleArtMmHg(
      subCardiacPhase,
      cv.sbpMmHg,
      cv.dbpMmHg,
      cv.svrDynSecPerCm5,
      cv.contractilityFactor
    ),
    plethNorm: samplePlethNorm(
      subCardiacPhase,
      cv.pulsePressureMmHg,
      cv.svrDynSecPerCm5
    ),
    capnoMmHg: sampleCapnoMmHg(
      subBreathTime,
      timing.tiSec,
      timing.teSec,
      resp.etCO2MmHg
    ),
    pawCmH2O: resp.pawCmH2O,
    flowLPerSec: resp.flowLPerSec,
    volumeMl: resp.lungVolumeMl,
  };
}
