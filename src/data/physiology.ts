/**
 * Single source of truth for physiological constants, defaults, limits,
 * and alarm thresholds. Every constant includes a TODO_VERIFY_SOURCE tag
 * and mirrors /src/data/paramMeta.ts for runtime auditability.
 */

import type {
  AlarmThresholds,
  IERatioId,
  LungMechanicsParams,
  PatientDerived,
  PatientProfile,
  VentSettings,
} from '../simulation/types';

export const DT_SEC = 0.01; // 100 Hz fixed physics step
export const WAVEFORM_SAMPLES_PER_STEP = 2; // 200 Hz waveform sampling
export const WAVEFORM_HZ = 200;

export const MAX_FRAME_DELTA_SEC = 0.25; // Runner catch-up cap
export const MAX_STEPS_PER_FRAME = 100; // Runner step cap per frame

export const DEFAULT_PATIENT: PatientProfile = {
  ageYears: 40,
  sex: 'male',
  totalBodyWeightKg: 70,
  heightCm: 175,
};

export const PATIENT_LIMITS = {
  ageYears: { min: 18, max: 90 },
  totalBodyWeightKg: { min: 30, max: 200 },
  heightCm: { min: 120, max: 220 },
} as const;

export function roundToNearest10(value: number): number {
  return Math.round(value / 10) * 10;
}

export function computePatientDerived(patient: PatientProfile): PatientDerived {
  const heightM = patient.heightCm / 100;
  const bmiKgPerM2 = patient.totalBodyWeightKg / (heightM * heightM);

  // Devine IBW formula // TODO_VERIFY_SOURCE
  const heightInches = patient.heightCm / 2.54;
  const inchesOver60 = heightInches - 60;
  const rawIbw =
    patient.sex === 'male'
      ? 50 + 2.3 * inchesOver60
      : 45.5 + 2.3 * inchesOver60;
  const idealBodyWeightKg = Math.max(30, rawIbw);

  // James Lean Body Mass formula (used by Schnider 1998) // TODO_VERIFY_SOURCE
  const wOverH = patient.totalBodyWeightKg / patient.heightCm;
  const rawLbm =
    patient.sex === 'male'
      ? 1.1 * patient.totalBodyWeightKg - 128 * wOverH * wOverH
      : 1.07 * patient.totalBodyWeightKg - 148 * wOverH * wOverH;
  // Clamp to prevent non-physical negative LBM at extreme BMI // TODO_VERIFY_SOURCE
  const leanBodyMassKg = Math.max(0.4 * patient.totalBodyWeightKg, Math.min(patient.totalBodyWeightKg, rawLbm));

  return {
    bmiKgPerM2,
    idealBodyWeightKg,
    leanBodyMassKg,
  };
}

export const DEFAULT_LUNG_MECHANICS: LungMechanicsParams = {
  resistanceCmH2OPerLPerSec: 10, // TODO_VERIFY_SOURCE (placeholder healthy intubated ETT + airway)
  complianceMlPerCmH2O: 50, // TODO_VERIFY_SOURCE (textbook/typical intubated adult)
};

export const LUNG_LIMITS = {
  resistanceCmH2OPerLPerSec: { min: 1, max: 60, step: 1 },
  complianceMlPerCmH2O: { min: 5, max: 100, step: 1 },
} as const;

export const IE_RATIOS: ReadonlyArray<{ id: IERatioId; eFactor: number; label: string }> = [
  { id: '2:1', eFactor: 0.5, label: '2:1' },
  { id: '1:1', eFactor: 1.0, label: '1:1' },
  { id: '1:1.5', eFactor: 1.5, label: '1:1.5' },
  { id: '1:2', eFactor: 2.0, label: '1:2' },
  { id: '1:3', eFactor: 3.0, label: '1:3' },
  { id: '1:4', eFactor: 4.0, label: '1:4' },
];

export function getEFactorForIE(ie: IERatioId): number {
  const found = IE_RATIOS.find((item) => item.id === ie);
  return found ? found.eFactor : 2.0;
}

export const VENT_LIMITS = {
  tidalVolumeMl: { min: 100, max: 1000, step: 10 },
  deltaPInspCmH2O: { min: 5, max: 40, step: 1 },
  respiratoryRateBpm: { min: 4, max: 40, step: 1 },
  peepSetCmH2O: { min: 0, max: 20, step: 1 },
  inspPausePct: { min: 0, max: 30, step: 5 },
  fiO2Fraction: { min: 0.21, max: 1.0, step: 0.01 },
  pMaxCmH2O: 45, // High-pressure inspiratory truncation limit // TODO_VERIFY_SOURCE
  maxLungVolumeMl: 4500, // Numerical stability upper clamp // TODO_VERIFY_SOURCE
} as const;

export function createDefaultVentSettings(derived: PatientDerived): VentSettings {
  const rawVt = roundToNearest10(7 * derived.idealBodyWeightKg);
  const clampedVt = Math.max(
    VENT_LIMITS.tidalVolumeMl.min,
    Math.min(VENT_LIMITS.tidalVolumeMl.max, rawVt)
  );
  return {
    mode: 'VCV',
    tidalVolumeMl: clampedVt,
    deltaPInspCmH2O: 14,
    respiratoryRateBpm: 12,
    peepSetCmH2O: 5,
    ieRatio: '1:2',
    inspPausePct: 10,
    fiO2Fraction: 0.5,
  };
}

export const RESP_GAS_CONSTANTS = {
  barometricPressureMmHg: 760, // TODO_VERIFY_SOURCE (textbook sea level)
  waterVaporPressureMmHg: 47, // TODO_VERIFY_SOURCE (textbook at 37 C)
  respiratoryQuotient: 0.8, // TODO_VERIFY_SOURCE (textbook)
  vco2MlPerMinPerKgIbw: 3.0, // TODO_VERIFY_SOURCE (placeholder anesthetized resting metabolism)
  deadSpaceMlPerKgIbw: 2.2, // TODO_VERIFY_SOURCE (placeholder anatomic + apparatus dead space)
  etCo2GradientMmHg: 4.0, // TODO_VERIFY_SOURCE (placeholder PaCO2 - EtCO2)
  aAGradientMmHg: 15.0, // TODO_VERIFY_SOURCE (placeholder alveolar-arterial O2 gradient)
  tauCo2Sec: 25.0, // TODO_VERIFY_SOURCE (placeholder first-order CO2 washin/washout lag)
  tauO2Sec: 12.0, // TODO_VERIFY_SOURCE (placeholder first-order O2 lag)
  paCO2MinMmHg: 15, // TODO_VERIFY_SOURCE (stability clamp)
  paCO2MaxMmHg: 120, // TODO_VERIFY_SOURCE (stability clamp)
  paO2MinMmHg: 25, // TODO_VERIFY_SOURCE (stability clamp)
  paO2MaxMmHg: 700, // TODO_VERIFY_SOURCE (stability clamp)
  co2FactorMmHgPerMlPerL: 0.863, // TODO_VERIFY_SOURCE (textbook alveolar gas constant)
  autoPeepDetectThresholdCmH2O: 0.5, // TODO_VERIFY_SOURCE
} as const;

export const CV_CONSTANTS = {
  baselineHrBpm: 72, // TODO_VERIFY_SOURCE (placeholder healthy adult)
  baselineSvMl: 80, // TODO_VERIFY_SOURCE (placeholder zero-Paw SV so resting SV ≈ 73 mL)
  baselineSvrDynSecPerCm5: 1250, // TODO_VERIFY_SOURCE (textbook/placeholder 800-1400 range)
  cvpMmHg: 4, // TODO_VERIFY_SOURCE (textbook/placeholder)
  arterialComplianceMlPerMmHg: 1.75, // TODO_VERIFY_SOURCE (placeholder for PP = SV / Ca)
  kPreloadPerCmH2O: 0.012, // TODO_VERIFY_SOURCE (placeholder venous return reduction per cmH2O mean Paw)
  preloadExponentAlpha: 0.75, // TODO_VERIFY_SOURCE (placeholder Frank-Starling curvature < 1)
  tauPreloadSec: 4.0, // TODO_VERIFY_SOURCE (placeholder venous capacitance lag)
  tauContractilitySec: 2.5, // TODO_VERIFY_SOURCE (placeholder)
  tauHrSec: 2.0, // TODO_VERIFY_SOURCE (placeholder fast vagal/sympathetic HR lag)
  tauSvrSec: 6.0, // TODO_VERIFY_SOURCE (placeholder slower vascular SVR lag)
  baroHrGainBpmPerMmHg: 0.7, // TODO_VERIFY_SOURCE (placeholder baroreflex HR sensitivity)
  baroSvrGainPerMmHg: 0.012, // TODO_VERIFY_SOURCE (placeholder baroreflex SVR fractional sensitivity)
  baroHrDeltaMinBpm: -28, // TODO_VERIFY_SOURCE (clamp)
  baroHrDeltaMaxBpm: 45, // TODO_VERIFY_SOURCE (clamp)
  baroSvrFracMin: -0.35, // TODO_VERIFY_SOURCE (clamp)
  baroSvrFracMax: 0.55, // TODO_VERIFY_SOURCE (clamp)
  preloadMin: 0.35, // TODO_VERIFY_SOURCE (clamp)
  preloadMax: 1.5, // TODO_VERIFY_SOURCE (clamp)
  contractilityMin: 0.35, // TODO_VERIFY_SOURCE (clamp)
  contractilityMax: 2.0, // TODO_VERIFY_SOURCE (clamp)
  svrMinDynSecPerCm5: 350, // TODO_VERIFY_SOURCE (clamp)
  svrMaxDynSecPerCm5: 3200, // TODO_VERIFY_SOURCE (clamp)
  hrMinBpm: 30, // TODO_VERIFY_SOURCE (clamp)
  hrMaxBpm: 190, // TODO_VERIFY_SOURCE (clamp)
  mapMinMmHg: 25, // TODO_VERIFY_SOURCE (clamp)
  mapMaxMmHg: 220, // TODO_VERIFY_SOURCE (clamp)
} as const;

export const DEFAULT_ALARM_THRESHOLDS: AlarmThresholds = {
  highPpeakCmH2O: 35,
  autoPeepCmH2O: 1.0,
  lowVteMl: 300,
  lowMvLPerMin: 3.5,
  lowSpO2Pct: 92,
  lowMapMmHg: 60,
  highMapMmHg: 115,
  bradycardiaBpm: 50,
  tachycardiaBpm: 115,
};

export const ALARM_PERSISTENCE_SEC = 3.0; // TODO_VERIFY_SOURCE
export const ALARM_HYSTERESIS_FRACTION = 0.05; // 5% hysteresis to prevent flapping
