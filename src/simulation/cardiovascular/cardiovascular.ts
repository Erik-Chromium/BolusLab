/**
 * Cardiovascular preload/contractility/SVR/HR loop with one-step delayed baroreflex.
 * Drugs and ventilator changes act exclusively through preload, contractility,
 * SVR, HR, or baroreflex gain — MAP is strictly a derived hemodynamic output.
 */

import { CV_CONSTANTS } from '../../data/physiology';
import type { CardiovascularState, DrugEffectFactors } from '../types';
import { clamp, expApproach } from '../utils';

function computePressures(
  svMl: number,
  coLPerMin: number,
  svrDynSecPerCm5: number
): {
  mapMmHg: number;
  pulsePressureMmHg: number;
  dbpMmHg: number;
  sbpMmHg: number;
} {
  const c = CV_CONSTANTS;
  const rawMap = c.cvpMmHg + (coLPerMin * svrDynSecPerCm5) / 80;
  const mapMmHg = clamp(rawMap, c.mapMinMmHg, c.mapMaxMmHg);
  const pulsePressureMmHg = clamp(
    svMl / c.arterialComplianceMlPerMmHg,
    10,
    120
  );
  const rawDbp = mapMmHg - pulsePressureMmHg / 3;
  const dbpMmHg = Math.max(10, rawDbp);
  const sbpMmHg = Math.max(dbpMmHg + 5, dbpMmHg + pulsePressureMmHg);
  return { mapMmHg, pulsePressureMmHg, dbpMmHg, sbpMmHg };
}

export function createInitialCardiovascularState(
  initialMeanAirwayPressureCmH2O: number
): CardiovascularState {
  const c = CV_CONSTANTS;
  const preloadFactor = clamp(
    1 - c.kPreloadPerCmH2O * initialMeanAirwayPressureCmH2O,
    c.preloadMin,
    c.preloadMax
  );
  const contractilityFactor = 1.0;
  const heartRateBpm = c.baselineHrBpm;
  const svrDynSecPerCm5 = c.baselineSvrDynSecPerCm5;
  const strokeVolumeMl =
    c.baselineSvMl * Math.pow(preloadFactor, c.preloadExponentAlpha) * contractilityFactor;
  const cardiacOutputLPerMin = (heartRateBpm * strokeVolumeMl) / 1000;
  const { mapMmHg, pulsePressureMmHg, dbpMmHg, sbpMmHg } = computePressures(
    strokeVolumeMl,
    cardiacOutputLPerMin,
    svrDynSecPerCm5
  );

  return {
    heartRateBpm,
    preloadFactor,
    contractilityFactor,
    svrDynSecPerCm5,
    strokeVolumeMl,
    cardiacOutputLPerMin,
    sbpMmHg,
    dbpMmHg,
    mapMmHg,
    pulsePressureMmHg,
    // Set setpoint to resting equilibrium MAP so baseline has zero drift
    mapSetpointMmHg: mapMmHg,
    baroreflexBluntingFraction: 0,
    cardiacPhase01: 0,
  };
}

export function stepCardiovascular(
  prev: CardiovascularState,
  meanAirwayPressureCmH2O: number,
  effects: DrugEffectFactors,
  baroreflexEnabled: boolean,
  dtSec: number
): CardiovascularState {
  const c = CV_CONSTANTS;

  // Heart-lung interaction + drug preload factor (venous capacitance lag)
  const targetPreload = clamp(
    (1 - c.kPreloadPerCmH2O * Math.max(0, meanAirwayPressureCmH2O)) *
      effects.preloadFactor,
    c.preloadMin,
    c.preloadMax
  );
  const preloadFactor = clamp(
    expApproach(prev.preloadFactor, targetPreload, c.tauPreloadSec, dtSec),
    c.preloadMin,
    c.preloadMax
  );

  // Contractility
  const targetContractility = clamp(
    effects.contractilityFactor,
    c.contractilityMin,
    c.contractilityMax
  );
  const contractilityFactor = clamp(
    expApproach(
      prev.contractilityFactor,
      targetContractility,
      c.tauContractilitySec,
      dtSec
    ),
    c.contractilityMin,
    c.contractilityMax
  );

  // Baroreflex acts on PREVIOUS step's MAP to avoid algebraic loops
  const bluntingFraction = clamp(1 - effects.baroreflexGainFactor, 0, 0.95);
  const effectiveGain = baroreflexEnabled ? 1 - bluntingFraction : 0;
  const mapErrorMmHg = prev.mapSetpointMmHg - prev.mapMmHg; // > 0 when hypotensive

  const hrReflexDelta = clamp(
    mapErrorMmHg * c.baroHrGainBpmPerMmHg * effectiveGain,
    c.baroHrDeltaMinBpm,
    c.baroHrDeltaMaxBpm
  );
  const svrReflexFrac = clamp(
    mapErrorMmHg * c.baroSvrGainPerMmHg * effectiveGain,
    c.baroSvrFracMin,
    c.baroSvrFracMax
  );

  const targetHrBpm = clamp(
    c.baselineHrBpm + hrReflexDelta,
    c.hrMinBpm,
    c.hrMaxBpm
  );
  const heartRateBpm = clamp(
    expApproach(prev.heartRateBpm, targetHrBpm, c.tauHrSec, dtSec),
    c.hrMinBpm,
    c.hrMaxBpm
  );

  const targetSvr = clamp(
    c.baselineSvrDynSecPerCm5 * effects.svrFactor * (1 + svrReflexFrac),
    c.svrMinDynSecPerCm5,
    c.svrMaxDynSecPerCm5
  );
  const svrDynSecPerCm5 = clamp(
    expApproach(prev.svrDynSecPerCm5, targetSvr, c.tauSvrSec, dtSec),
    c.svrMinDynSecPerCm5,
    c.svrMaxDynSecPerCm5
  );

  const strokeVolumeMl = clamp(
    c.baselineSvMl *
      Math.pow(preloadFactor, c.preloadExponentAlpha) *
      contractilityFactor,
    10,
    200
  );
  const cardiacOutputLPerMin = clamp(
    (heartRateBpm * strokeVolumeMl) / 1000,
    0.5,
    25
  );

  const { mapMmHg, pulsePressureMmHg, dbpMmHg, sbpMmHg } = computePressures(
    strokeVolumeMl,
    cardiacOutputLPerMin,
    svrDynSecPerCm5
  );

  // Advance continuous cardiac phase [0, 1) driven by live HR
  const rawPhase = prev.cardiacPhase01 + (heartRateBpm / 60) * dtSec;
  const cardiacPhase01 = rawPhase - Math.floor(rawPhase);

  return {
    heartRateBpm,
    preloadFactor,
    contractilityFactor,
    svrDynSecPerCm5,
    strokeVolumeMl,
    cardiacOutputLPerMin,
    sbpMmHg,
    dbpMmHg,
    mapMmHg,
    pulsePressureMmHg,
    mapSetpointMmHg: prev.mapSetpointMmHg,
    baroreflexBluntingFraction: bluntingFraction,
    cardiacPhase01,
  };
}
