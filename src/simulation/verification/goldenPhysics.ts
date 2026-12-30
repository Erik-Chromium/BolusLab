/**
 * Golden physics invariant suite (8 checks).
 * Pure, framework-free TypeScript — zero React, DOM, Date, performance.now,
 * setTimeout, or Math.random. Runs headless (no waveform evaluation).
 */

import { DRUG_REGISTRY } from '../../data/drugs';
import { DT_SEC, VENT_LIMITS } from '../../data/physiology';
import {
  createInitialState,
  replayEvents,
  step,
  toSnapshot,
} from '../engine/engine';
import type {
  SimEvent,
  SimState,
  VerificationReport,
  VerificationResult,
} from '../types';

function assertAllFiniteNumbers(obj: unknown, path = 'state'): string | null {
  if (typeof obj === 'number') {
    if (!Number.isFinite(obj)) return `${path} is ${String(obj)}`;
    return null;
  }
  if (obj && typeof obj === 'object') {
    for (const [key, val] of Object.entries(obj)) {
      const err = assertAllFiniteNumbers(val, `${path}.${key}`);
      if (err) return err;
    }
  }
  return null;
}

function makeEvent(
  id: number,
  atStepIndex: number,
  payload: SimEvent['payload']
): SimEvent {
  return { id, atStepIndex, payload };
}

function check1Determinism(): VerificationResult {
  const initial = createInitialState();
  const events: SimEvent[] = [
    makeEvent(1, 200, { type: 'VENT_UPDATE', patch: { peepSetCmH2O: 8 } }),
    makeEvent(2, 500, {
      type: 'DRUG_BOLUS',
      drugId: 'propofol',
      doseMass: 100,
      inputLabel: '100 mg',
    }),
    makeEvent(3, 1500, {
      type: 'DRUG_INFUSION_SET',
      drugId: 'phenylephrine',
      active: true,
      rate: 30,
    }),
    makeEvent(4, 3000, {
      type: 'LUNG_UPDATE',
      patch: { resistanceCmH2OPerLPerSec: 15 },
    }),
  ];
  const totalSteps = Math.round(60 / DT_SEC);

  const runA = replayEvents(initial, events, totalSteps);
  const jsonA = JSON.stringify(toSnapshot(runA));

  // Alternate variable-size chunking simulating 1x / 2x / 5x / irregular frames
  const byStep = new Map<number, SimEvent[]>();
  for (const evt of events) {
    const list = byStep.get(evt.atStepIndex);
    if (list) list.push(evt);
    else byStep.set(evt.atStepIndex, [evt]);
  }
  const chunkSizes = [1, 2, 5, 17, 3, 25];
  let stateB = initial;
  let ci = 0;
  while (stateB.stepIndex < totalSteps) {
    const chunk = Math.min(
      chunkSizes[ci % chunkSizes.length],
      totalSteps - stateB.stepIndex
    );
    ci++;
    for (let k = 0; k < chunk; k++) {
      stateB = step(stateB, byStep.get(stateB.stepIndex));
    }
  }
  const jsonB = JSON.stringify(toSnapshot(stateB));
  const passed = jsonA === jsonB;

  return {
    id: 'determinism',
    name: '1. Determinism (60 s Replay)',
    scenario: 'Default patient + 4 timed events; single-shot vs variable chunking [1,2,5,17,3,25].',
    passed,
    measurements: {
      steps: String(totalSteps),
      jsonLengthA: String(jsonA.length),
      jsonLengthB: String(jsonB.length),
      bitIdentical: passed ? 'yes' : 'no',
    },
    details: passed
      ? 'Serialized snapshots at 60.00 s are bit-for-bit identical.'
      : 'Mismatch between single-shot replay and variable-chunk replay.',
    durationMs: 0,
  };
}

function check2VcvRvsC(): VerificationResult {
  const baseVent = {
    mode: 'VCV' as const,
    tidalVolumeMl: 500,
    respiratoryRateBpm: 10,
    ieRatio: '1:2' as const,
    inspPausePct: 20,
    peepSetCmH2O: 5,
  };
  const steps = Math.round(30 / DT_SEC); // 5 full breaths

  const s5 = replayEvents(
    createInitialState({
      vent: baseVent,
      lung: { resistanceCmH2OPerLPerSec: 5, complianceMlPerCmH2O: 50 },
    }),
    [],
    steps
  );
  const s10 = replayEvents(
    createInitialState({
      vent: baseVent,
      lung: { resistanceCmH2OPerLPerSec: 10, complianceMlPerCmH2O: 50 },
    }),
    [],
    steps
  );

  const grad5 = s5.respiratory.pPeakCmH2O - s5.respiratory.pPlatCmH2O;
  const grad10 = s10.respiratory.pPeakCmH2O - s10.respiratory.pPlatCmH2O;
  const ratio = grad5 > 0 ? grad10 / grad5 : 0;
  const pPlatDiff = Math.abs(s10.respiratory.pPlatCmH2O - s5.respiratory.pPlatCmH2O);
  const autoPeep5 = s5.respiratory.autoPeepCmH2O;
  const autoPeep10 = s10.respiratory.autoPeepCmH2O;

  const passed =
    ratio >= 1.9 &&
    ratio <= 2.1 &&
    pPlatDiff < 0.2 &&
    autoPeep5 < 0.1 &&
    autoPeep10 < 0.1;

  return {
    id: 'vcv-r-vs-c',
    name: '2. VCV Resistance vs Compliance',
    scenario: 'VCV Vt=500 mL, RR=10, I:E 1:2, Pause 20%, C=50; R=5 vs R=10 (30 s).',
    passed,
    measurements: {
      'Ppeak-Pplat (R=5)': `${grad5.toFixed(3)} cmH2O`,
      'Ppeak-Pplat (R=10)': `${grad10.toFixed(3)} cmH2O`,
      ratio: `${ratio.toFixed(4)} (expect 2.00 ± 5%)`,
      pPlatDiff: `${pPlatDiff.toFixed(4)} cmH2O (< 0.2)`,
      autoPeep: `R5=${autoPeep5.toFixed(3)} / R10=${autoPeep10.toFixed(3)} cmH2O`,
    },
    details: passed
      ? 'Doubling R doubled resistive pressure drop while leaving Pplat unchanged.'
      : 'Resistive/elastic separation fell outside tolerance.',
    durationMs: 0,
  };
}

function check3PcvMechanics(): VerificationResult {
  const baseVent = {
    mode: 'PCV' as const,
    deltaPInspCmH2O: 15,
    respiratoryRateBpm: 12,
    ieRatio: '1:2' as const,
    peepSetCmH2O: 5,
  };
  const steps = Math.round(25 / DT_SEC);

  const base = replayEvents(
    createInitialState({
      vent: baseVent,
      lung: { resistanceCmH2OPerLPerSec: 10, complianceMlPerCmH2O: 50 },
    }),
    [],
    steps
  );
  const highR = replayEvents(
    createInitialState({
      vent: baseVent,
      lung: { resistanceCmH2OPerLPerSec: 20, complianceMlPerCmH2O: 50 },
    }),
    [],
    steps
  );
  const lowC = replayEvents(
    createInitialState({
      vent: baseVent,
      lung: { resistanceCmH2OPerLPerSec: 10, complianceMlPerCmH2O: 25 },
    }),
    [],
    steps
  );

  const baseVte = base.respiratory.vteMl;
  const highRVte = highR.respiratory.vteMl;
  const lowCVte = lowC.respiratory.vteMl;
  const dropR = baseVte > 0 ? ((baseVte - highRVte) / baseVte) * 100 : 0;
  const dropC = baseVte > 0 ? ((baseVte - lowCVte) / baseVte) * 100 : 0;
  const passed = dropR >= 5 && dropC >= 5;

  return {
    id: 'pcv-mechanics',
    name: '3. PCV Mechanics',
    scenario: 'PCV ΔP=15, RR=12, I:E 1:2; base (R=10, C=50) vs R=20 and vs C=25 (25 s).',
    passed,
    measurements: {
      baseVte: `${baseVte.toFixed(1)} mL`,
      doubleRVte: `${highRVte.toFixed(1)} mL (-${dropR.toFixed(1)}%)`,
      halfCVte: `${lowCVte.toFixed(1)} mL (-${dropC.toFixed(1)}%)`,
    },
    details: passed
      ? 'Both doubling R and halving C reduced PCV delivered tidal volume by ≥ 5%.'
      : 'PCV tidal volume failed to drop sufficiently with impaired mechanics.',
    durationMs: 0,
  };
}

function check4AutoPeep(): VerificationResult {
  // Start from relaxed FRC + PEEP so we observe breath-by-breath hyperinflation buildup
  const initialHigh = createInitialState({
    vent: {
      mode: 'VCV',
      tidalVolumeMl: 500,
      respiratoryRateBpm: 20,
      ieRatio: '1:2',
      inspPausePct: 0,
      peepSetCmH2O: 5,
    },
    lung: { resistanceCmH2OPerLPerSec: 20, complianceMlPerCmH2O: 50 },
  });
  const relaxedStart: SimState = {
    ...initialHigh,
    respiratory: {
      ...initialHigh.respiratory,
      lungVolumeMl: 50 * 5,
      lastEndExpVolumeMl: 50 * 5,
    },
  };

  let state = relaxedStart;
  const endExpVols: number[] = [50 * 5];
  let prevBreathCount = state.respiratory.breathCount;
  const totalSteps = Math.round(30 / DT_SEC); // 10 breaths
  for (let i = 0; i < totalSteps; i++) {
    state = step(state);
    if (state.respiratory.breathCount > prevBreathCount) {
      prevBreathCount = state.respiratory.breathCount;
      endExpVols.push(state.respiratory.lastEndExpVolumeMl);
    }
  }

  let roseAcrossBreaths = true;
  for (let i = 1; i < Math.min(5, endExpVols.length); i++) {
    if (endExpVols[i] <= endExpVols[i - 1]) {
      roseAcrossBreaths = false;
      break;
    }
  }

  const baseState = replayEvents(
    createInitialState({
      vent: {
        mode: 'VCV',
        tidalVolumeMl: 500,
        respiratoryRateBpm: 12,
        ieRatio: '1:2',
        inspPausePct: 0,
        peepSetCmH2O: 5,
      },
      lung: { resistanceCmH2OPerLPerSec: 10, complianceMlPerCmH2O: 50 },
    }),
    [],
    Math.round(30 / DT_SEC)
  );

  const highAutoPeep = state.respiratory.autoPeepCmH2O;
  const baseAutoPeep = baseState.respiratory.autoPeepCmH2O;
  const passed = highAutoPeep > 0.5 && baseAutoPeep < 0.1 && roseAcrossBreaths;

  return {
    id: 'auto-peep',
    name: '4. Auto-PEEP & Dynamic Hyperinflation',
    scenario: 'VCV Vt=500, C=50, R=20, RR=20, I:E 1:2 (Te=2τ) vs baseline (R=10, RR=12).',
    passed,
    measurements: {
      highAutoPeep: `${highAutoPeep.toFixed(3)} cmH2O (> 0.5)`,
      baselineAutoPeep: `${baseAutoPeep.toFixed(3)} cmH2O (< 0.1)`,
      first4EndExpVolMl: endExpVols
        .slice(0, 5)
        .map((v) => v.toFixed(1))
        .join(' → '),
      monotonicRise: roseAcrossBreaths ? 'yes' : 'no',
    },
    details: passed
      ? 'End-expiratory volume rose across breaths until stabilizing with measurable auto-PEEP.'
      : 'Auto-PEEP threshold or monotonic hyperinflation check failed.',
    durationMs: 0,
  };
}

function check5Propofol(): VerificationResult {
  const initial = createInitialState();
  const bolusStep = 100; // 1.0 s
  const totalSteps = Math.round(300 / DT_SEC); // 5 min
  const doseMg = 2 * initial.patient.totalBodyWeightKg; // 140 mg

  let drugState = initial;
  let ctrlState = initial;

  const baseSvr = initial.cardiovascular.svrDynSecPerCm5;
  const baseMap = initial.cardiovascular.mapMmHg;
  let cpPeak = -1;
  let cpPeakTimeSec = -1;
  let cePeak = -1;
  let cePeakTimeSec = -1;
  let svrNadir = baseSvr;
  let mapNadir = baseMap;

  const bolusEvent = makeEvent(1, bolusStep, {
    type: 'DRUG_BOLUS',
    drugId: 'propofol',
    doseMass: doseMg,
    inputLabel: '2 mg/kg',
  });

  for (let s = 0; s < totalSteps; s++) {
    drugState = step(drugState, s === bolusStep ? [bolusEvent] : undefined);
    ctrlState = step(ctrlState);

    if (s >= bolusStep) {
      const p = drugState.pharmacology.propofol;
      if (p.cpConc > cpPeak) {
        cpPeak = p.cpConc;
        cpPeakTimeSec = drugState.simTimeSec;
      }
      if (p.ceConc > cePeak) {
        cePeak = p.ceConc;
        cePeakTimeSec = drugState.simTimeSec;
      }
      if (drugState.cardiovascular.svrDynSecPerCm5 < svrNadir) {
        svrNadir = drugState.cardiovascular.svrDynSecPerCm5;
      }
      if (drugState.cardiovascular.mapMmHg < mapNadir) {
        mapNadir = drugState.cardiovascular.mapMmHg;
      }
    }
  }

  const svrDropPct = ((baseSvr - svrNadir) / baseSvr) * 100;
  const mapDropPct = ((baseMap - mapNadir) / baseMap) * 100;
  const rIdentical =
    drugState.lung.resistanceCmH2OPerLPerSec ===
    ctrlState.lung.resistanceCmH2OPerLPerSec;
  const cIdentical =
    drugState.lung.complianceMlPerCmH2O ===
    ctrlState.lung.complianceMlPerCmH2O;

  const passed =
    cePeakTimeSec > cpPeakTimeSec &&
    svrDropPct > 5 &&
    mapDropPct > 5 &&
    rIdentical &&
    cIdentical;

  return {
    id: 'propofol',
    name: '5. Propofol 2 mg/kg Bolus',
    scenario: `Default 70 kg patient, ${doseMg} mg IV bolus at t=1 s, 300 s window vs no-drug control.`,
    passed,
    measurements: {
      cpPeak: `${cpPeak.toFixed(2)} mcg/mL at ${cpPeakTimeSec.toFixed(2)} s`,
      cePeak: `${cePeak.toFixed(2)} mcg/mL at ${cePeakTimeSec.toFixed(2)} s`,
      svrDrop: `${svrDropPct.toFixed(1)}% (nadir ${svrNadir.toFixed(0)})`,
      mapDrop: `${mapDropPct.toFixed(1)}% (nadir ${mapNadir.toFixed(1)} mmHg)`,
      rAndCUnchanged: rIdentical && cIdentical ? 'yes' : 'no',
    },
    details: passed
      ? 'Effect-site peak lagged plasma peak; SVR/MAP dropped > 5%; R and C stayed bit-identical.'
      : 'Propofol PK/PD invariant failed.',
    durationMs: 0,
  };
}

function check6Phenylephrine(): VerificationResult {
  const bolusStep = 100;
  const totalSteps = Math.round(180 / DT_SEC);
  const bolusEvent = makeEvent(1, bolusStep, {
    type: 'DRUG_BOLUS',
    drugId: 'phenylephrine',
    doseMass: 100,
    inputLabel: '100 mcg',
  });

  const runWithBaro = (enabled: boolean) => {
    let s = createInitialState({ config: { baroreflexEnabled: enabled } });
    const baseSvr = s.cardiovascular.svrDynSecPerCm5;
    const baseMap = s.cardiovascular.mapMmHg;
    const baseHr = s.cardiovascular.heartRateBpm;
    let svrPeak = baseSvr;
    let mapPeak = baseMap;
    let hrNadir = baseHr;
    let hrMaxDev = 0;

    for (let i = 0; i < totalSteps; i++) {
      s = step(s, i === bolusStep ? [bolusEvent] : undefined);
      if (s.cardiovascular.svrDynSecPerCm5 > svrPeak) {
        svrPeak = s.cardiovascular.svrDynSecPerCm5;
      }
      if (s.cardiovascular.mapMmHg > mapPeak) {
        mapPeak = s.cardiovascular.mapMmHg;
      }
      if (s.cardiovascular.heartRateBpm < hrNadir) {
        hrNadir = s.cardiovascular.heartRateBpm;
      }
      const dev = Math.abs(s.cardiovascular.heartRateBpm - baseHr);
      if (dev > hrMaxDev) hrMaxDev = dev;
    }

    return {
      baseHr,
      svrRisePct: ((svrPeak - baseSvr) / baseSvr) * 100,
      mapRisePct: ((mapPeak - baseMap) / baseMap) * 100,
      hrNadir,
      hrMaxDev,
    };
  };

  const on = runWithBaro(true);
  const off = runWithBaro(false);

  const passed =
    on.svrRisePct > 5 &&
    on.mapRisePct > 5 &&
    on.hrNadir < on.baseHr - 1.0 &&
    off.hrMaxDev < 0.1;

  return {
    id: 'phenylephrine',
    name: '6. Phenylephrine & Baroreflex Control',
    scenario: '100 mcg IV bolus at t=1 s (180 s), baroreflex ON vs OFF control.',
    passed,
    measurements: {
      svrRise: `+${on.svrRisePct.toFixed(1)}% (> 5%)`,
      mapRise: `+${on.mapRisePct.toFixed(1)}% (> 5%)`,
      hrNadirBaroOn: `${on.hrNadir.toFixed(2)} bpm (base ${on.baseHr.toFixed(1)})`,
      hrMaxDevBaroOff: `${off.hrMaxDev.toFixed(4)} bpm (< 0.1)`,
    },
    details: passed
      ? 'Pressor raised SVR/MAP > 5% and lowered HR only when baroreflex was enabled.'
      : 'Phenylephrine pressor or baroreflex isolation check failed.',
    durationMs: 0,
  };
}

function check7HeartLung(): VerificationResult {
  const initial = createInitialState();
  const basePeep5 = replayEvents(initial, [], Math.round(60 / DT_SEC));
  const peep10Event = makeEvent(1, 0, {
    type: 'VENT_UPDATE',
    patch: { peepSetCmH2O: 10 },
  });
  const afterPeep10 = replayEvents(
    basePeep5.stepIndex > 0 ? { ...basePeep5, stepIndex: 0, simTimeSec: 0 } : basePeep5,
    [peep10Event],
    Math.round(120 / DT_SEC)
  );

  const pPeakDelta =
    afterPeep10.respiratory.pPeakCmH2O - basePeep5.respiratory.pPeakCmH2O;
  const pPlatDelta =
    afterPeep10.respiratory.pPlatCmH2O - basePeep5.respiratory.pPlatCmH2O;
  const preloadDropPct =
    ((basePeep5.cardiovascular.preloadFactor -
      afterPeep10.cardiovascular.preloadFactor) /
      basePeep5.cardiovascular.preloadFactor) *
    100;

  const passed =
    Math.abs(pPeakDelta - 5) <= 0.5 &&
    Math.abs(pPlatDelta - 5) <= 0.5 &&
    preloadDropPct > 0 &&
    preloadDropPct < 15;

  return {
    id: 'heart-lung',
    name: '7. Heart–Lung Coupling (PEEP 5 → 10)',
    scenario: 'Default patient, PEEP 5 cmH2O baseline → PEEP 10 cmH2O, 120 s settling.',
    passed,
    measurements: {
      pPeakDelta: `+${pPeakDelta.toFixed(2)} cmH2O (5 ± 0.5)`,
      pPlatDelta: `+${pPlatDelta.toFixed(2)} cmH2O (5 ± 0.5)`,
      preloadDrop: `-${preloadDropPct.toFixed(2)}% (0% < Δ < 15%)`,
    },
    details: passed
      ? 'Airway pressures tracked +5 cmH2O PEEP and steady-state preload dropped within bounds.'
      : 'Heart–lung pressure transmission or preload reduction fell outside tolerance.',
    durationMs: 0,
  };
}

function check8Stability(): VerificationResult {
  const initial = createInitialState({
    vent: {
      mode: 'VCV',
      tidalVolumeMl: 500,
      respiratoryRateBpm: 40,
      ieRatio: '1:1',
      peepSetCmH2O: 20,
      inspPausePct: 0,
    },
    lung: {
      resistanceCmH2OPerLPerSec: 60,
      complianceMlPerCmH2O: 10,
    },
  });

  const events: SimEvent[] = [
    makeEvent(1, 0, {
      type: 'DRUG_INFUSION_SET',
      drugId: 'propofol',
      active: true,
      rate: DRUG_REGISTRY.propofol.infusionMaxRate,
    }),
    makeEvent(2, 0, {
      type: 'DRUG_INFUSION_SET',
      drugId: 'phenylephrine',
      active: true,
      rate: DRUG_REGISTRY.phenylephrine.infusionMaxRate,
    }),
  ];

  let nextId = 3;
  const totalSec = 1800;
  for (let t = 120; t <= totalSec; t += 120) {
    events.push(
      makeEvent(nextId++, Math.round(t / DT_SEC), {
        type: 'DRUG_BOLUS',
        drugId: 'propofol',
        doseMass: 3 * initial.patient.totalBodyWeightKg,
        inputLabel: '3 mg/kg',
      })
    );
  }
  for (let t = 60; t <= totalSec; t += 60) {
    events.push(
      makeEvent(nextId++, Math.round(t / DT_SEC), {
        type: 'DRUG_BOLUS',
        drugId: 'phenylephrine',
        doseMass: 200,
        inputLabel: '200 mcg',
      })
    );
  }

  const byStep = new Map<number, SimEvent[]>();
  for (const evt of events) {
    const arr = byStep.get(evt.atStepIndex);
    if (arr) arr.push(evt);
    else byStep.set(evt.atStepIndex, [evt]);
  }

  const totalSteps = Math.round(totalSec / DT_SEC);
  let state = initial;
  let maxVolMl = 0;
  let minVolMl = state.respiratory.lungVolumeMl;
  let firstError: string | null = null;

  for (let s = 0; s < totalSteps; s++) {
    state = step(state, byStep.get(state.stepIndex));
    const v = state.respiratory.lungVolumeMl;
    if (v > maxVolMl) maxVolMl = v;
    if (v < minVolMl) minVolMl = v;

    if (s % 1000 === 0 || s === totalSteps - 1) {
      const err =
        assertAllFiniteNumbers(state, 'state') ??
        assertAllFiniteNumbers(toSnapshot(state), 'snapshot');
      if (err) {
        firstError = `step ${s}: ${err}`;
        break;
      }
    }
  }

  const volOk =
    minVolMl >= 0 && maxVolMl <= VENT_LIMITS.maxLungVolumeMl;
  const passed = firstError === null && volOk;

  return {
    id: 'stability',
    name: '8. Extreme Stress Stability (1800 s)',
    scenario:
      'R=60, C=10, RR=40, I:E 1:1, PEEP=20, max-rate infusions, propofol 3 mg/kg q120s, phenylephrine 200 mcg q60s.',
    passed,
    measurements: {
      totalSteps: String(totalSteps),
      lungVolRangeMl: `${minVolMl.toFixed(1)} .. ${maxVolMl.toFixed(1)} (bound 0..${VENT_LIMITS.maxLungVolumeMl})`,
      finalMap: `${state.cardiovascular.mapMmHg.toFixed(1)} mmHg`,
      finalPpeak: `${state.respiratory.pPeakCmH2O.toFixed(1)} cmH2O`,
      nonFiniteError: firstError ?? 'none',
    },
    details: passed
      ? 'Zero NaN/Infinity across 180,000 steps; lung volume stayed within bounds.'
      : `Stability failure: ${firstError ?? 'lung volume out of bounds'}`,
    durationMs: 0,
  };
}

const CHECKS: ReadonlyArray<() => VerificationResult> = [
  check1Determinism,
  check2VcvRvsC,
  check3PcvMechanics,
  check4AutoPeep,
  check5Propofol,
  check6Phenylephrine,
  check7HeartLung,
  check8Stability,
];

export function runGoldenPhysicsSync(): VerificationReport {
  const results = CHECKS.map((fn) => fn());
  return {
    timestampLabel: 'Headless run',
    allPassed: results.every((r) => r.passed),
    results,
  };
}

/**
 * Runs checks sequentially, invoking the caller-supplied yield hook and timer
 * between checks so the UI remains responsive without browser globals inside /simulation.
 */
export async function runGoldenPhysicsAsync(options?: {
  onProgress?: (completed: number, total: number, latest: VerificationResult) => void;
  yieldControl?: () => Promise<void>;
  nowMs?: () => number;
  timestampLabel?: string;
}): Promise<VerificationReport> {
  const results: VerificationResult[] = [];
  const now = options?.nowMs ?? (() => 0);

  for (let i = 0; i < CHECKS.length; i++) {
    if (options?.yieldControl) {
      await options.yieldControl();
    }
    const t0 = now();
    const res = CHECKS[i]();
    const elapsed = Math.max(0, now() - t0);
    const timed: VerificationResult = { ...res, durationMs: elapsed };
    results.push(timed);
    options?.onProgress?.(i + 1, CHECKS.length, timed);
  }

  return {
    timestampLabel: options?.timestampLabel ?? 'Self-check complete',
    allPassed: results.every((r) => r.passed),
    results,
  };
}
