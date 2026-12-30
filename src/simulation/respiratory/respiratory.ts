/**
 * Single-compartment RC respiratory mechanics and simplified gas exchange.
 * State variable V = lungVolumeMl (mL above relaxed volume at 0 cmH2O).
 * Exact exponential solution is used for PCV and passive expiration so
 * the solver remains unconditionally stable even when tau = R*C < DT_SEC.
 */

import {
  getEFactorForIE,
  RESP_GAS_CONSTANTS,
  VENT_LIMITS,
} from '../../data/physiology';
import type {
  LungMechanicsParams,
  PatientDerived,
  RespiratoryState,
  VentSettings,
} from '../types';
import { clamp, expApproach, sanitizeFinite, severinghausSpO2Pct } from '../utils';

const PHASE_EPS_SEC = 1e-9;

export interface BreathTiming {
  tTotalSec: number;
  tiSec: number;
  tFlowSec: number;
  teSec: number;
}

export function computeBreathTiming(vent: VentSettings): BreathTiming {
  const rr = clamp(
    vent.respiratoryRateBpm,
    VENT_LIMITS.respiratoryRateBpm.min,
    VENT_LIMITS.respiratoryRateBpm.max
  );
  const tTotalSec = 60 / rr;
  const eFactor = getEFactorForIE(vent.ieRatio);
  const tiSec = tTotalSec / (1 + eFactor);
  const pauseFrac =
    vent.mode === 'VCV'
      ? clamp(vent.inspPausePct / 100, 0, VENT_LIMITS.inspPausePct.max / 100)
      : 0;
  const tFlowSec = Math.max(0.02, tiSec * (1 - pauseFrac));
  const teSec = Math.max(0.02, tTotalSec - tiSec);
  return { tTotalSec, tiSec, tFlowSec, teSec };
}

function computeTauSec(lung: LungMechanicsParams): number {
  const r = Math.max(0.5, lung.resistanceCmH2OPerLPerSec);
  const cLiters = Math.max(0.001, lung.complianceMlPerCmH2O / 1000);
  return r * cLiters;
}

function computeGasTargets(
  vteMl: number,
  vent: VentSettings,
  derived: PatientDerived
): { paCO2Target: number; paO2Target: number } {
  const g = RESP_GAS_CONSTANTS;
  const vdMl = g.deadSpaceMlPerKgIbw * derived.idealBodyWeightKg;
  const vco2MlPerMin = g.vco2MlPerMinPerKgIbw * derived.idealBodyWeightKg;
  const vaLPerMin = Math.max(0.01, ((vteMl - vdMl) * vent.respiratoryRateBpm) / 1000);

  const paCO2Target = clamp(
    (g.co2FactorMmHgPerMlPerL * vco2MlPerMin) / vaLPerMin,
    g.paCO2MinMmHg,
    g.paCO2MaxMmHg
  );

  const pAO2 =
    vent.fiO2Fraction * (g.barometricPressureMmHg - g.waterVaporPressureMmHg) -
    paCO2Target / g.respiratoryQuotient;
  const paO2Target = clamp(pAO2 - g.aAGradientMmHg, g.paO2MinMmHg, g.paO2MaxMmHg);

  return { paCO2Target, paO2Target };
}

/**
 * Computes an exact analytical steady-state initialization so the monitor
 * displays physiologically settled values at t = 0 with zero startup jump.
 */
export function createInitialRespiratoryState(
  vent: VentSettings,
  lung: LungMechanicsParams,
  derived: PatientDerived
): RespiratoryState {
  const c = Math.max(1, lung.complianceMlPerCmH2O);
  const r = Math.max(0.5, lung.resistanceCmH2OPerLPerSec);
  const tauSec = computeTauSec(lung);
  const timing = computeBreathTiming(vent);
  const vPeep = c * vent.peepSetCmH2O;
  const expTe = Math.exp(-timing.teSec / tauSec);

  let vEndExp = vPeep;
  let vEndInsp = vPeep;
  let pPeak = vent.peepSetCmH2O;
  let meanPaw = vent.peepSetCmH2O;

  if (vent.mode === 'VCV') {
    const deliveredVt = vent.tidalVolumeMl;
    const autoDv = expTe < 0.999 ? (deliveredVt * expTe) / (1 - expTe) : 0;
    vEndExp = vPeep + autoDv;
    vEndInsp = vEndExp + deliveredVt;
    const flowLPerSec = deliveredVt / 1000 / timing.tFlowSec;
    pPeak = Math.min(VENT_LIMITS.pMaxCmH2O, vEndInsp / c + r * flowLPerSec);
    // Approximate mean airway pressure across flow, pause, and exp phases
    const meanFlowPaw =
      (vEndExp / c + vEndInsp / c) / 2 + r * flowLPerSec;
    const meanPausePaw = vEndInsp / c;
    meanPaw =
      (meanFlowPaw * timing.tFlowSec +
        meanPausePaw * (timing.tiSec - timing.tFlowSec) +
        vent.peepSetCmH2O * timing.teSec) /
      timing.tTotalSec;
  } else {
    const pTarget = Math.min(
      VENT_LIMITS.pMaxCmH2O,
      vent.peepSetCmH2O + vent.deltaPInspCmH2O
    );
    const vTarget = c * pTarget;
    const expTi = Math.exp(-timing.tiSec / tauSec);
    const denom = 1 - expTi * expTe;
    vEndExp =
      denom > 1e-6
        ? (vTarget * (1 - expTi) * expTe + vPeep * (1 - expTe)) / denom
        : vPeep;
    vEndInsp = vTarget + (vEndExp - vTarget) * expTi;
    pPeak = pTarget;
    meanPaw =
      (pTarget * timing.tiSec + vent.peepSetCmH2O * timing.teSec) /
      timing.tTotalSec;
  }

  vEndExp = clamp(vEndExp, 0, VENT_LIMITS.maxLungVolumeMl);
  vEndInsp = clamp(vEndInsp, 0, VENT_LIMITS.maxLungVolumeMl);

  const pPlat = vEndInsp / c;
  const autoPeep = Math.max(0, vEndExp / c - vent.peepSetCmH2O);
  const peepTotal = vent.peepSetCmH2O + autoPeep;
  const vtiMl = Math.max(0, vEndInsp - vEndExp);
  const vteMl = vtiMl;
  const mvLPerMin = (vteMl / 1000) * vent.respiratoryRateBpm;
  const { paCO2Target, paO2Target } = computeGasTargets(vteMl, vent, derived);
  const etCO2MmHg = Math.max(0, paCO2Target - RESP_GAS_CONSTANTS.etCo2GradientMmHg);

  return {
    lungVolumeMl: vEndExp,
    breathTimeSec: 0,
    inInspPause: false,
    inspTruncatedByPMax: false,

    pawCmH2O: vent.peepSetCmH2O,
    palvCmH2O: vEndExp / c,
    flowLPerSec: 0,

    breathPeakPawCmH2O: vent.peepSetCmH2O,
    breathEndInspPalvCmH2O: pPlat,
    breathVtiAccumMl: 0,
    breathVteAccumMl: 0,
    breathPawSumCmH2O: 0,
    breathSampleCount: 0,
    breathCount: 0,
    lastEndExpVolumeMl: vEndExp,

    pPeakCmH2O: pPeak,
    pPlatCmH2O: pPlat,
    peepSetCmH2O: vent.peepSetCmH2O,
    autoPeepCmH2O: autoPeep,
    peepTotalCmH2O: peepTotal,
    drivingPressureCmH2O: Math.max(0, pPlat - peepTotal),
    vtiMl,
    vteMl,
    minuteVentilationLPerMin: mvLPerMin,
    tauSec,
    meanAirwayPressureCmH2O: meanPaw,

    paCO2MmHg: paCO2Target,
    paO2MmHg: paO2Target,
    etCO2MmHg,
    spO2Pct: severinghausSpO2Pct(paO2Target),
  };
}

export function stepRespiratory(
  prev: RespiratoryState,
  vent: VentSettings,
  lung: LungMechanicsParams,
  derived: PatientDerived,
  dtSec: number
): RespiratoryState {
  const c = Math.max(1, lung.complianceMlPerCmH2O);
  const r = Math.max(0.5, lung.resistanceCmH2OPerLPerSec);
  const tauSec = computeTauSec(lung);
  const timing = computeBreathTiming(vent);

  let vNext = prev.lungVolumeMl;
  let pawCmH2O = vent.peepSetCmH2O;
  let flowLPerSec = 0;
  let inInspPause = false;
  let inspTruncatedByPMax = prev.inspTruncatedByPMax;
  let breathEndInspPalvCmH2O = prev.breathEndInspPalvCmH2O;
  let breathPeakPawCmH2O = prev.breathPeakPawCmH2O;

  const t = prev.breathTimeSec;

  if (t < timing.tiSec - PHASE_EPS_SEC) {
    // Inspiration phase
    if (vent.mode === 'VCV') {
      if (t < timing.tFlowSec - PHASE_EPS_SEC) {
        if (inspTruncatedByPMax) {
          // Already hit high-pressure limit this breath; hold volume at zero flow
          flowLPerSec = 0;
          inInspPause = true;
          vNext = prev.lungVolumeMl;
          pawCmH2O = Math.min(VENT_LIMITS.pMaxCmH2O, vNext / c);
          breathEndInspPalvCmH2O = vNext / c;
        } else {
          // Square constant inspiratory flow
          const targetFlowLPerSec = vent.tidalVolumeMl / 1000 / timing.tFlowSec;
          const remainingVtMl = Math.max(0, vent.tidalVolumeMl - prev.breathVtiAccumMl);
          const stepDvMl = Math.min(targetFlowLPerSec * 1000 * dtSec, remainingVtMl);
          const actualFlowLPerSec = stepDvMl / (1000 * dtSec);
          const candidateV = prev.lungVolumeMl + stepDvMl;
          const candidatePaw = candidateV / c + r * actualFlowLPerSec;

          if (candidatePaw > VENT_LIMITS.pMaxCmH2O + 1e-6) {
            // High-pressure limit truncates inspiration
            inspTruncatedByPMax = true;
            flowLPerSec = 0;
            vNext = prev.lungVolumeMl;
            pawCmH2O = VENT_LIMITS.pMaxCmH2O;
            breathPeakPawCmH2O = Math.max(breathPeakPawCmH2O, VENT_LIMITS.pMaxCmH2O);
            breathEndInspPalvCmH2O = vNext / c;
          } else {
            vNext = candidateV;
            flowLPerSec = actualFlowLPerSec;
            pawCmH2O = candidatePaw;
            breathEndInspPalvCmH2O = vNext / c;
          }
        }
      } else {
        // VCV inspiratory pause: zero flow => Paw = Palv = Pplat
        flowLPerSec = 0;
        inInspPause = true;
        vNext = prev.lungVolumeMl;
        pawCmH2O = vNext / c;
        breathEndInspPalvCmH2O = pawCmH2O;
      }
    } else {
      // PCV: exact exponential solution toward C * pTarget
      const requestedP = vent.peepSetCmH2O + vent.deltaPInspCmH2O;
      const pTarget = Math.min(VENT_LIMITS.pMaxCmH2O, requestedP);
      if (requestedP > VENT_LIMITS.pMaxCmH2O + 1e-6) {
        inspTruncatedByPMax = true;
      }
      const vTarget = c * pTarget;
      const expDecay = Math.exp(-dtSec / tauSec);
      vNext = vTarget + (prev.lungVolumeMl - vTarget) * expDecay;
      flowLPerSec = (vNext - prev.lungVolumeMl) / (1000 * dtSec);
      pawCmH2O = pTarget;
      breathEndInspPalvCmH2O = vNext / c;
    }
  } else {
    // Passive expiration: exact exponential decay toward C * PEEP_set
    const vPeep = c * vent.peepSetCmH2O;
    const expDecay = Math.exp(-dtSec / tauSec);
    vNext = vPeep + (prev.lungVolumeMl - vPeep) * expDecay;
    flowLPerSec = (vNext - prev.lungVolumeMl) / (1000 * dtSec);
    pawCmH2O = vent.peepSetCmH2O;
  }

  // Numerical stability clamps
  vNext = clamp(vNext, 0, VENT_LIMITS.maxLungVolumeMl);
  const palvCmH2O = clamp(vNext / c, 0, VENT_LIMITS.maxLungVolumeMl);
  pawCmH2O = clamp(pawCmH2O, 0, VENT_LIMITS.pMaxCmH2O + 5);
  flowLPerSec = sanitizeFinite(flowLPerSec, 0);

  const dvMl = vNext - prev.lungVolumeMl;
  const breathVtiAccumMl = prev.breathVtiAccumMl + (dvMl > 0 ? dvMl : 0);
  const breathVteAccumMl = prev.breathVteAccumMl + (dvMl < 0 ? -dvMl : 0);
  breathPeakPawCmH2O = Math.max(breathPeakPawCmH2O, pawCmH2O);
  const breathPawSumCmH2O = prev.breathPawSumCmH2O + pawCmH2O;
  const breathSampleCount = prev.breathSampleCount + 1;

  // Gas exchange update (first-order lag toward alveolar target using latest Vte)
  const effectiveVteMl = prev.vteMl;
  const { paCO2Target, paO2Target } = computeGasTargets(effectiveVteMl, vent, derived);
  const g = RESP_GAS_CONSTANTS;
  const paCO2MmHg = clamp(
    expApproach(prev.paCO2MmHg, paCO2Target, g.tauCo2Sec, dtSec),
    g.paCO2MinMmHg,
    g.paCO2MaxMmHg
  );
  const paO2MmHg = clamp(
    expApproach(prev.paO2MmHg, paO2Target, g.tauO2Sec, dtSec),
    g.paO2MinMmHg,
    g.paO2MaxMmHg
  );
  const etCO2MmHg = Math.max(0, paCO2MmHg - g.etCo2GradientMmHg);
  const spO2Pct = severinghausSpO2Pct(paO2MmHg);

  // Breath completion check
  let nextBreathTimeSec = t + dtSec;
  if (nextBreathTimeSec >= timing.tTotalSec - PHASE_EPS_SEC) {
    const autoPeepCmH2O = Math.max(0, palvCmH2O - vent.peepSetCmH2O);
    const peepTotalCmH2O = vent.peepSetCmH2O + autoPeepCmH2O;
    const pPlatCmH2O = breathEndInspPalvCmH2O;
    const drivingPressureCmH2O = Math.max(0, pPlatCmH2O - peepTotalCmH2O);
    const minuteVentilationLPerMin =
      (breathVteAccumMl / 1000) * vent.respiratoryRateBpm;
    const meanAirwayPressureCmH2O =
      breathPawSumCmH2O / Math.max(1, breathSampleCount);

    const wrappedTime = Math.max(0, nextBreathTimeSec - timing.tTotalSec);

    return {
      lungVolumeMl: vNext,
      breathTimeSec: wrappedTime >= timing.tTotalSec ? 0 : wrappedTime,
      inInspPause: false,
      inspTruncatedByPMax: false,

      pawCmH2O,
      palvCmH2O,
      flowLPerSec,

      breathPeakPawCmH2O: vent.peepSetCmH2O,
      breathEndInspPalvCmH2O: palvCmH2O,
      breathVtiAccumMl: 0,
      breathVteAccumMl: 0,
      breathPawSumCmH2O: 0,
      breathSampleCount: 0,
      breathCount: prev.breathCount + 1,
      lastEndExpVolumeMl: vNext,

      pPeakCmH2O: breathPeakPawCmH2O,
      pPlatCmH2O,
      peepSetCmH2O: vent.peepSetCmH2O,
      autoPeepCmH2O,
      peepTotalCmH2O,
      drivingPressureCmH2O,
      vtiMl: breathVtiAccumMl,
      vteMl: breathVteAccumMl,
      minuteVentilationLPerMin,
      tauSec,
      meanAirwayPressureCmH2O,

      paCO2MmHg,
      paO2MmHg,
      etCO2MmHg,
      spO2Pct,
    };
  }

  return {
    ...prev,
    lungVolumeMl: vNext,
    breathTimeSec: nextBreathTimeSec,
    inInspPause,
    inspTruncatedByPMax,
    pawCmH2O,
    palvCmH2O,
    flowLPerSec,
    breathPeakPawCmH2O,
    breathEndInspPalvCmH2O,
    breathVtiAccumMl,
    breathVteAccumMl,
    breathPawSumCmH2O,
    breathSampleCount,
    peepSetCmH2O: vent.peepSetCmH2O,
    tauSec,
    paCO2MmHg,
    paO2MmHg,
    etCO2MmHg,
    spO2Pct,
  };
}
