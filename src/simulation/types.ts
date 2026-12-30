/**
 * Pure simulation types for Anesthesia Lab (Phase 1).
 * No React, DOM, browser APIs, Date, performance.now, rAF, or Math.random.
 * All numeric fields carry explicit physical unit suffixes.
 */

export type Sex = 'male' | 'female';

export type VentMode = 'VCV' | 'PCV';

export type IERatioId = '2:1' | '1:1' | '1:1.5' | '1:2' | '1:3' | '1:4';

export type DrugId = 'propofol' | 'phenylephrine';

export type EffectChannel =
  | 'svr'
  | 'preload'
  | 'contractility'
  | 'baroreflexGain'
  | 'hypnoticDepth';

export type ParamStatus = 'textbook' | 'published-model' | 'placeholder';

export interface ParamMetaEntry {
  name: string;
  value: string;
  unit: string;
  status: ParamStatus;
  source: string;
  note: string;
}

export interface PatientProfile {
  ageYears: number;
  sex: Sex;
  totalBodyWeightKg: number;
  heightCm: number;
}

export interface PatientDerived {
  bmiKgPerM2: number;
  idealBodyWeightKg: number;
  leanBodyMassKg: number;
}

export interface VentSettings {
  mode: VentMode;
  tidalVolumeMl: number;
  deltaPInspCmH2O: number;
  respiratoryRateBpm: number;
  peepSetCmH2O: number;
  ieRatio: IERatioId;
  inspPausePct: number; // 0..30, % of Ti (VCV only)
  fiO2Fraction: number; // 0.21..1.00
}

export interface LungMechanicsParams {
  resistanceCmH2OPerLPerSec: number;
  complianceMlPerCmH2O: number;
}

export interface RespiratoryState {
  // Continuous state
  lungVolumeMl: number; // Volume above relaxed volume at 0 cmH2O
  breathTimeSec: number;
  inInspPause: boolean;
  inspTruncatedByPMax: boolean;

  // Instantaneous outputs
  pawCmH2O: number;
  palvCmH2O: number;
  flowLPerSec: number; // > 0 inspiratory, < 0 expiratory

  // Intra-breath accumulators
  breathPeakPawCmH2O: number;
  breathEndInspPalvCmH2O: number;
  breathVtiAccumMl: number;
  breathVteAccumMl: number;
  breathPawSumCmH2O: number;
  breathSampleCount: number;
  breathCount: number;
  lastEndExpVolumeMl: number;

  // End-of-breath derived metrics
  pPeakCmH2O: number;
  pPlatCmH2O: number;
  peepSetCmH2O: number;
  autoPeepCmH2O: number;
  peepTotalCmH2O: number;
  drivingPressureCmH2O: number;
  vtiMl: number;
  vteMl: number;
  minuteVentilationLPerMin: number;
  tauSec: number;
  meanAirwayPressureCmH2O: number;

  // Gas exchange
  paCO2MmHg: number;
  paO2MmHg: number;
  etCO2MmHg: number;
  spO2Pct: number;
}

export interface CardiovascularState {
  heartRateBpm: number;
  preloadFactor: number;
  contractilityFactor: number;
  svrDynSecPerCm5: number;
  strokeVolumeMl: number;
  cardiacOutputLPerMin: number;
  sbpMmHg: number;
  dbpMmHg: number;
  mapMmHg: number;
  pulsePressureMmHg: number;
  mapSetpointMmHg: number;
  baroreflexBluntingFraction: number;
  cardiacPhase01: number;
}

export interface DrugPKParams {
  v1L: number;
  v2L: number;
  v3L: number;
  k10PerMin: number;
  k12PerMin: number;
  k13PerMin: number;
  k21PerMin: number;
  k31PerMin: number;
  ke0PerMin: number;
}

export interface EffectSpec {
  channel: EffectChannel;
  ec50: number;
  hillSlope: number;
  emaxFraction: number; // Signed fraction; negative = reduction, positive = increase
}

export interface DrugDefinition {
  id: DrugId;
  displayName: string;
  doseUnit: string; // 'mg' or 'mcg' (mass unit for central compartment)
  concentrationUnit: string; // 'mcg/mL' or 'ng/mL'
  bolusDefaultDose: number;
  bolusMaxDose: number;
  infusionRateUnit: string; // 'mcg/kg/min' or 'mcg/min'
  infusionDefaultRate: number;
  infusionMaxRate: number;
  usesWeightForInfusion: boolean;
  pk: (patient: PatientProfile, derived: PatientDerived) => DrugPKParams;
  effects: EffectSpec[];
}

export interface DrugCompartmentState {
  a1Mass: number; // central compartment mass (doseUnit)
  a2Mass: number; // rapid peripheral mass (doseUnit)
  a3Mass: number; // slow peripheral mass (doseUnit)
  cpConc: number; // plasma concentration (concentrationUnit)
  ceConc: number; // effect-site concentration (concentrationUnit)
  infusionActive: boolean;
  infusionRate: number; // in DrugDefinition.infusionRateUnit
  totalBolusMass: number;
  totalInfusedMass: number;
}

export type PharmacologyState = Record<DrugId, DrugCompartmentState>;

export interface DrugEffectFactors {
  svrFactor: number;
  preloadFactor: number;
  contractilityFactor: number;
  baroreflexGainFactor: number;
  hypnoticDepthIndex0to100: number;
}

export interface SimulationConfig {
  baroreflexEnabled: boolean;
}

export interface SimState {
  stepIndex: number;
  simTimeSec: number;
  patient: PatientProfile;
  patientDerived: PatientDerived;
  vent: VentSettings;
  lung: LungMechanicsParams;
  config: SimulationConfig;
  respiratory: RespiratoryState;
  cardiovascular: CardiovascularState;
  pharmacology: PharmacologyState;
  effects: DrugEffectFactors;
  hypnoticDepthIndex0to100: number;
}

export type SimEventPayload =
  | { type: 'VENT_UPDATE'; patch: Partial<VentSettings> }
  | { type: 'LUNG_UPDATE'; patch: Partial<LungMechanicsParams> }
  | { type: 'DRUG_BOLUS'; drugId: DrugId; doseMass: number; inputLabel: string }
  | { type: 'DRUG_INFUSION_SET'; drugId: DrugId; active: boolean; rate: number }
  | { type: 'PATIENT_SETUP'; patient: PatientProfile };

export interface SimEvent {
  id: number;
  atStepIndex: number;
  payload: SimEventPayload;
}

export type AlarmId =
  | 'HIGH_PPEAK'
  | 'AUTO_PEEP'
  | 'LOW_VTE'
  | 'LOW_MV'
  | 'LOW_SPO2'
  | 'LOW_MAP'
  | 'HIGH_MAP'
  | 'BRADYCARDIA'
  | 'TACHYCARDIA';

export type AlarmSeverity = 'warning' | 'critical';

export interface AlarmThresholds {
  highPpeakCmH2O: number;
  autoPeepCmH2O: number;
  lowVteMl: number;
  lowMvLPerMin: number;
  lowSpO2Pct: number;
  lowMapMmHg: number;
  highMapMmHg: number;
  bradycardiaBpm: number;
  tachycardiaBpm: number;
}

export interface AlarmStatus {
  id: AlarmId;
  label: string;
  severity: AlarmSeverity;
  active: boolean;
  acknowledged: boolean;
  valueText: string;
  thresholdText: string;
  pendingSeconds: number;
}

export interface LogEntry {
  id: number;
  stepIndex: number;
  simTimeSec: number;
  kind: 'drug' | 'vent' | 'lab' | 'alarm' | 'patient' | 'system';
  message: string;
  severity?: AlarmSeverity;
}

export interface WaveformSample {
  ecgMv: number;
  artMmHg: number;
  plethNorm: number;
  capnoMmHg: number;
  pawCmH2O: number;
  flowLPerSec: number;
  volumeMl: number;
}

export interface SimSnapshot {
  stepIndex: number;
  simTimeSec: number;
  patient: PatientProfile;
  patientDerived: PatientDerived;
  vent: VentSettings;
  lung: LungMechanicsParams;
  respiratory: {
    pPeakCmH2O: number;
    pPlatCmH2O: number;
    peepSetCmH2O: number;
    autoPeepCmH2O: number;
    peepTotalCmH2O: number;
    drivingPressureCmH2O: number;
    vtiMl: number;
    vteMl: number;
    minuteVentilationLPerMin: number;
    tauSec: number;
    meanAirwayPressureCmH2O: number;
    paCO2MmHg: number;
    paO2MmHg: number;
    etCO2MmHg: number;
    spO2Pct: number;
    breathCount: number;
    inspTruncatedByPMax: boolean;
  };
  cardiovascular: {
    heartRateBpm: number;
    preloadFactor: number;
    contractilityFactor: number;
    svrDynSecPerCm5: number;
    strokeVolumeMl: number;
    cardiacOutputLPerMin: number;
    sbpMmHg: number;
    dbpMmHg: number;
    mapMmHg: number;
    pulsePressureMmHg: number;
    baroreflexBluntingFraction: number;
  };
  pharmacology: Record<
    DrugId,
    {
      cpConc: number;
      ceConc: number;
      infusionActive: boolean;
      infusionRate: number;
      totalBolusMass: number;
      totalInfusedMass: number;
    }
  >;
  hypnoticDepthIndex0to100: number;
}

export interface VerificationResult {
  id: string;
  name: string;
  scenario: string;
  passed: boolean;
  measurements: Record<string, string>;
  details: string;
  durationMs: number;
}

export interface VerificationReport {
  timestampLabel: string;
  allPassed: boolean;
  results: VerificationResult[];
}
