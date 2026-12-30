/**
 * Pure fixed-step simulation engine (DT_SEC = 0.01 s).
 * Event-sourced: same initial state + same SimEvent list => bit-identical snapshot.
 * Zero browser APIs, React, DOM, Date, performance.now, or Math.random.
 */

import {
  computePatientDerived,
  createDefaultVentSettings,
  DEFAULT_LUNG_MECHANICS,
  DEFAULT_PATIENT,
  DT_SEC,
  LUNG_LIMITS,
  PATIENT_LIMITS,
  VENT_LIMITS,
} from '../../data/physiology';
import {
  createInitialCardiovascularState,
  stepCardiovascular,
} from '../cardiovascular/cardiovascular';
import {
  applyDrugBolus,
  computeDrugEffects,
  createInitialPharmacologyState,
  stepPharmacology,
} from '../pharmacology/pharmacology';
import {
  createInitialRespiratoryState,
  stepRespiratory,
} from '../respiratory/respiratory';
import type {
  LungMechanicsParams,
  PatientProfile,
  SimEvent,
  SimSnapshot,
  SimState,
  SimulationConfig,
  VentSettings,
} from '../types';
import { clamp, sanitizeFinite } from '../utils';

export function sanitizePatient(patient: PatientProfile): PatientProfile {
  return {
    ageYears: clamp(
      Math.round(patient.ageYears),
      PATIENT_LIMITS.ageYears.min,
      PATIENT_LIMITS.ageYears.max
    ),
    sex: patient.sex === 'female' ? 'female' : 'male',
    totalBodyWeightKg: clamp(
      patient.totalBodyWeightKg,
      PATIENT_LIMITS.totalBodyWeightKg.min,
      PATIENT_LIMITS.totalBodyWeightKg.max
    ),
    heightCm: clamp(
      patient.heightCm,
      PATIENT_LIMITS.heightCm.min,
      PATIENT_LIMITS.heightCm.max
    ),
  };
}

export function sanitizeVent(
  current: VentSettings,
  patch: Partial<VentSettings>
): VentSettings {
  const merged: VentSettings = { ...current, ...patch };
  return {
    mode: merged.mode === 'PCV' ? 'PCV' : 'VCV',
    tidalVolumeMl: clamp(
      merged.tidalVolumeMl,
      VENT_LIMITS.tidalVolumeMl.min,
      VENT_LIMITS.tidalVolumeMl.max
    ),
    deltaPInspCmH2O: clamp(
      merged.deltaPInspCmH2O,
      VENT_LIMITS.deltaPInspCmH2O.min,
      VENT_LIMITS.deltaPInspCmH2O.max
    ),
    respiratoryRateBpm: clamp(
      merged.respiratoryRateBpm,
      VENT_LIMITS.respiratoryRateBpm.min,
      VENT_LIMITS.respiratoryRateBpm.max
    ),
    peepSetCmH2O: clamp(
      merged.peepSetCmH2O,
      VENT_LIMITS.peepSetCmH2O.min,
      VENT_LIMITS.peepSetCmH2O.max
    ),
    ieRatio: merged.ieRatio,
    inspPausePct: clamp(
      merged.inspPausePct,
      VENT_LIMITS.inspPausePct.min,
      VENT_LIMITS.inspPausePct.max
    ),
    fiO2Fraction: clamp(
      merged.fiO2Fraction,
      VENT_LIMITS.fiO2Fraction.min,
      VENT_LIMITS.fiO2Fraction.max
    ),
  };
}

export function sanitizeLung(
  current: LungMechanicsParams,
  patch: Partial<LungMechanicsParams>
): LungMechanicsParams {
  const merged = { ...current, ...patch };
  return {
    resistanceCmH2OPerLPerSec: clamp(
      merged.resistanceCmH2OPerLPerSec,
      LUNG_LIMITS.resistanceCmH2OPerLPerSec.min,
      LUNG_LIMITS.resistanceCmH2OPerLPerSec.max
    ),
    complianceMlPerCmH2O: clamp(
      merged.complianceMlPerCmH2O,
      LUNG_LIMITS.complianceMlPerCmH2O.min,
      LUNG_LIMITS.complianceMlPerCmH2O.max
    ),
  };
}

export function createInitialState(options?: {
  patient?: PatientProfile;
  vent?: Partial<VentSettings>;
  lung?: Partial<LungMechanicsParams>;
  config?: Partial<SimulationConfig>;
}): SimState {
  const patient = sanitizePatient(options?.patient ?? DEFAULT_PATIENT);
  const patientDerived = computePatientDerived(patient);
  const baseVent = createDefaultVentSettings(patientDerived);
  const vent = sanitizeVent(baseVent, options?.vent ?? {});
  const lung = sanitizeLung(DEFAULT_LUNG_MECHANICS, options?.lung ?? {});
  const config: SimulationConfig = {
    baroreflexEnabled: options?.config?.baroreflexEnabled ?? true,
  };

  const respiratory = createInitialRespiratoryState(vent, lung, patientDerived);
  const cardiovascular = createInitialCardiovascularState(
    respiratory.meanAirwayPressureCmH2O
  );
  const pharmacology = createInitialPharmacologyState();
  const effects = computeDrugEffects(pharmacology);

  return {
    stepIndex: 0,
    simTimeSec: 0,
    patient,
    patientDerived,
    vent,
    lung,
    config,
    respiratory,
    cardiovascular,
    pharmacology,
    effects,
    hypnoticDepthIndex0to100: effects.hypnoticDepthIndex0to100,
  };
}

function applySingleEvent(state: SimState, event: SimEvent): SimState {
  const { payload } = event;
  switch (payload.type) {
    case 'VENT_UPDATE':
      return {
        ...state,
        vent: sanitizeVent(state.vent, payload.patch),
      };
    case 'LUNG_UPDATE':
      return {
        ...state,
        lung: sanitizeLung(state.lung, payload.patch),
      };
    case 'DRUG_BOLUS':
      return {
        ...state,
        pharmacology: applyDrugBolus(
          state.pharmacology,
          payload.drugId,
          payload.doseMass,
          state.patient,
          state.patientDerived
        ),
      };
    case 'DRUG_INFUSION_SET': {
      const prevDrug = state.pharmacology[payload.drugId];
      return {
        ...state,
        pharmacology: {
          ...state.pharmacology,
          [payload.drugId]: {
            ...prevDrug,
            infusionActive: payload.active,
            infusionRate: Math.max(0, sanitizeFinite(payload.rate, 0)),
          },
        },
      };
    }
    case 'PATIENT_SETUP':
      // Patient edits reset the simulation at the runner level
      return createInitialState({ patient: payload.patient, config: state.config });
  }
}

/**
 * Final output sanitizer guaranteeing zero NaN/Infinity propagation across subsystems.
 */
function sanitizeStateOutputs(state: SimState): SimState {
  const r = state.respiratory;
  const cv = state.cardiovascular;
  return {
    ...state,
    respiratory: {
      ...r,
      lungVolumeMl: sanitizeFinite(r.lungVolumeMl, 0),
      pawCmH2O: sanitizeFinite(r.pawCmH2O, 0),
      palvCmH2O: sanitizeFinite(r.palvCmH2O, 0),
      flowLPerSec: sanitizeFinite(r.flowLPerSec, 0),
      pPeakCmH2O: sanitizeFinite(r.pPeakCmH2O, 0),
      pPlatCmH2O: sanitizeFinite(r.pPlatCmH2O, 0),
      autoPeepCmH2O: sanitizeFinite(r.autoPeepCmH2O, 0),
      peepTotalCmH2O: sanitizeFinite(r.peepTotalCmH2O, 0),
      drivingPressureCmH2O: sanitizeFinite(r.drivingPressureCmH2O, 0),
      vtiMl: sanitizeFinite(r.vtiMl, 0),
      vteMl: sanitizeFinite(r.vteMl, 0),
      minuteVentilationLPerMin: sanitizeFinite(r.minuteVentilationLPerMin, 0),
      meanAirwayPressureCmH2O: sanitizeFinite(r.meanAirwayPressureCmH2O, 0),
      paCO2MmHg: sanitizeFinite(r.paCO2MmHg, 40),
      paO2MmHg: sanitizeFinite(r.paO2MmHg, 100),
      etCO2MmHg: sanitizeFinite(r.etCO2MmHg, 36),
      spO2Pct: sanitizeFinite(r.spO2Pct, 98),
    },
    cardiovascular: {
      ...cv,
      heartRateBpm: sanitizeFinite(cv.heartRateBpm, 72),
      preloadFactor: sanitizeFinite(cv.preloadFactor, 1),
      contractilityFactor: sanitizeFinite(cv.contractilityFactor, 1),
      svrDynSecPerCm5: sanitizeFinite(cv.svrDynSecPerCm5, 1250),
      strokeVolumeMl: sanitizeFinite(cv.strokeVolumeMl, 70),
      cardiacOutputLPerMin: sanitizeFinite(cv.cardiacOutputLPerMin, 5),
      sbpMmHg: sanitizeFinite(cv.sbpMmHg, 115),
      dbpMmHg: sanitizeFinite(cv.dbpMmHg, 72),
      mapMmHg: sanitizeFinite(cv.mapMmHg, 86),
      pulsePressureMmHg: sanitizeFinite(cv.pulsePressureMmHg, 43),
    },
    hypnoticDepthIndex0to100: sanitizeFinite(state.hypnoticDepthIndex0to100, 0),
  };
}

/**
 * Pure single fixed-step advance. Applies any events matching state.stepIndex
 * at the start of the step, then integrates PK/PD, respiratory, and CV loops.
 */
export function step(state: SimState, eventsForStep: ReadonlyArray<SimEvent> = []): SimState {
  let working = state;
  for (let i = 0; i < eventsForStep.length; i++) {
    const evt = eventsForStep[i];
    if (evt.atStepIndex === working.stepIndex) {
      working = applySingleEvent(working, evt);
    }
  }

  const pharmacology = stepPharmacology(
    working.pharmacology,
    working.patient,
    working.patientDerived,
    DT_SEC
  );
  const effects = computeDrugEffects(pharmacology);
  const respiratory = stepRespiratory(
    working.respiratory,
    working.vent,
    working.lung,
    working.patientDerived,
    DT_SEC
  );
  const cardiovascular = stepCardiovascular(
    working.cardiovascular,
    respiratory.meanAirwayPressureCmH2O,
    effects,
    working.config.baroreflexEnabled,
    DT_SEC
  );

  const nextStepIndex = working.stepIndex + 1;
  return sanitizeStateOutputs({
    ...working,
    stepIndex: nextStepIndex,
    simTimeSec: nextStepIndex * DT_SEC,
    pharmacology,
    effects,
    respiratory,
    cardiovascular,
    hypnoticDepthIndex0to100: effects.hypnoticDepthIndex0to100,
  });
}

/**
 * Deterministic headless event replay from initialState for totalSteps steps.
 * Chunking or speed never alters the result.
 */
export function replayEvents(
  initialState: SimState,
  events: ReadonlyArray<SimEvent>,
  totalSteps: number
): SimState {
  const byStep = new Map<number, SimEvent[]>();
  const sorted = [...events].sort(
    (a, b) => a.atStepIndex - b.atStepIndex || a.id - b.id
  );
  for (const evt of sorted) {
    const arr = byStep.get(evt.atStepIndex);
    if (arr) arr.push(evt);
    else byStep.set(evt.atStepIndex, [evt]);
  }

  let state = initialState;
  for (let s = 0; s < totalSteps; s++) {
    const list = byStep.get(state.stepIndex);
    state = step(state, list);
  }
  return state;
}

export function toSnapshot(state: SimState): SimSnapshot {
  return {
    stepIndex: state.stepIndex,
    simTimeSec: state.simTimeSec,
    patient: { ...state.patient },
    patientDerived: { ...state.patientDerived },
    vent: { ...state.vent },
    lung: { ...state.lung },
    respiratory: {
      pPeakCmH2O: state.respiratory.pPeakCmH2O,
      pPlatCmH2O: state.respiratory.pPlatCmH2O,
      peepSetCmH2O: state.respiratory.peepSetCmH2O,
      autoPeepCmH2O: state.respiratory.autoPeepCmH2O,
      peepTotalCmH2O: state.respiratory.peepTotalCmH2O,
      drivingPressureCmH2O: state.respiratory.drivingPressureCmH2O,
      vtiMl: state.respiratory.vtiMl,
      vteMl: state.respiratory.vteMl,
      minuteVentilationLPerMin: state.respiratory.minuteVentilationLPerMin,
      tauSec: state.respiratory.tauSec,
      meanAirwayPressureCmH2O: state.respiratory.meanAirwayPressureCmH2O,
      paCO2MmHg: state.respiratory.paCO2MmHg,
      paO2MmHg: state.respiratory.paO2MmHg,
      etCO2MmHg: state.respiratory.etCO2MmHg,
      spO2Pct: state.respiratory.spO2Pct,
      breathCount: state.respiratory.breathCount,
      inspTruncatedByPMax: state.respiratory.inspTruncatedByPMax,
    },
    cardiovascular: {
      heartRateBpm: state.cardiovascular.heartRateBpm,
      preloadFactor: state.cardiovascular.preloadFactor,
      contractilityFactor: state.cardiovascular.contractilityFactor,
      svrDynSecPerCm5: state.cardiovascular.svrDynSecPerCm5,
      strokeVolumeMl: state.cardiovascular.strokeVolumeMl,
      cardiacOutputLPerMin: state.cardiovascular.cardiacOutputLPerMin,
      sbpMmHg: state.cardiovascular.sbpMmHg,
      dbpMmHg: state.cardiovascular.dbpMmHg,
      mapMmHg: state.cardiovascular.mapMmHg,
      pulsePressureMmHg: state.cardiovascular.pulsePressureMmHg,
      baroreflexBluntingFraction: state.cardiovascular.baroreflexBluntingFraction,
    },
    pharmacology: {
      propofol: {
        cpConc: state.pharmacology.propofol.cpConc,
        ceConc: state.pharmacology.propofol.ceConc,
        infusionActive: state.pharmacology.propofol.infusionActive,
        infusionRate: state.pharmacology.propofol.infusionRate,
        totalBolusMass: state.pharmacology.propofol.totalBolusMass,
        totalInfusedMass: state.pharmacology.propofol.totalInfusedMass,
      },
      phenylephrine: {
        cpConc: state.pharmacology.phenylephrine.cpConc,
        ceConc: state.pharmacology.phenylephrine.ceConc,
        infusionActive: state.pharmacology.phenylephrine.infusionActive,
        infusionRate: state.pharmacology.phenylephrine.infusionRate,
        totalBolusMass: state.pharmacology.phenylephrine.totalBolusMass,
        totalInfusedMass: state.pharmacology.phenylephrine.totalInfusedMass,
      },
    },
    hypnoticDepthIndex0to100: state.hypnoticDepthIndex0to100,
  };
}
