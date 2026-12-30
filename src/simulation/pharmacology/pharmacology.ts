/**
 * Generic 3-compartment PK + effect-site RK4 solver driven by /src/data/drugs.ts.
 * Rate constants are stored in min^-1 and converted to s^-1 once via perMinToPerSec().
 * Physiological effects compose multiplicatively per channel.
 */

import { DRUG_ORDER, DRUG_REGISTRY } from '../../data/drugs';
import type {
  DrugCompartmentState,
  DrugDefinition,
  DrugEffectFactors,
  DrugId,
  DrugPKParams,
  PatientDerived,
  PatientProfile,
  PharmacologyState,
} from '../types';
import { clamp, perMinToPerSec, sanitizeFinite } from '../utils';

interface CompartmentVec {
  a1: number;
  a2: number;
  a3: number;
  ce: number;
}

interface RatesPerSec {
  k10: number;
  k12: number;
  k13: number;
  k21: number;
  k31: number;
  ke0: number;
  v1L: number;
}

function toRatesPerSec(pk: DrugPKParams): RatesPerSec {
  return {
    k10: perMinToPerSec(pk.k10PerMin),
    k12: perMinToPerSec(pk.k12PerMin),
    k13: perMinToPerSec(pk.k13PerMin),
    k21: perMinToPerSec(pk.k21PerMin),
    k31: perMinToPerSec(pk.k31PerMin),
    ke0: perMinToPerSec(pk.ke0PerMin),
    v1L: Math.max(0.1, pk.v1L),
  };
}

function infusionMassPerSec(
  def: DrugDefinition,
  state: DrugCompartmentState,
  patient: PatientProfile
): number {
  if (!state.infusionActive || state.infusionRate <= 0) return 0;
  if (def.id === 'propofol') {
    // rate is mcg/kg/min -> mg/s
    return (state.infusionRate * patient.totalBodyWeightKg) / 1000 / 60;
  }
  // phenylephrine: rate is mcg/min -> mcg/s
  return state.infusionRate / 60;
}

function deriv(
  y: CompartmentVec,
  r: RatesPerSec,
  infusionRateMassPerSec: number
): CompartmentVec {
  const da1 =
    infusionRateMassPerSec -
    (r.k10 + r.k12 + r.k13) * y.a1 +
    r.k21 * y.a2 +
    r.k31 * y.a3;
  const da2 = r.k12 * y.a1 - r.k21 * y.a2;
  const da3 = r.k13 * y.a1 - r.k31 * y.a3;
  const cp = y.a1 / r.v1L;
  const dce = r.ke0 * (cp - y.ce);
  return { a1: da1, a2: da2, a3: da3, ce: dce };
}

function addScaled(
  base: CompartmentVec,
  k: CompartmentVec,
  scale: number
): CompartmentVec {
  return {
    a1: base.a1 + k.a1 * scale,
    a2: base.a2 + k.a2 * scale,
    a3: base.a3 + k.a3 * scale,
    ce: base.ce + k.ce * scale,
  };
}

export function createInitialPharmacologyState(): PharmacologyState {
  const empty = (def: DrugDefinition): DrugCompartmentState => ({
    a1Mass: 0,
    a2Mass: 0,
    a3Mass: 0,
    cpConc: 0,
    ceConc: 0,
    infusionActive: false,
    infusionRate: def.infusionDefaultRate,
    totalBolusMass: 0,
    totalInfusedMass: 0,
  });

  return {
    propofol: empty(DRUG_REGISTRY.propofol),
    phenylephrine: empty(DRUG_REGISTRY.phenylephrine),
  };
}

export function applyDrugBolus(
  pharm: PharmacologyState,
  drugId: DrugId,
  doseMass: number,
  patient: PatientProfile,
  derived: PatientDerived
): PharmacologyState {
  const def = DRUG_REGISTRY[drugId];
  const pk = def.pk(patient, derived);
  const safeDose = clamp(doseMass, 0, def.bolusMaxDose * 2);
  const prev = pharm[drugId];
  const a1Mass = prev.a1Mass + safeDose;
  return {
    ...pharm,
    [drugId]: {
      ...prev,
      a1Mass,
      cpConc: sanitizeFinite(a1Mass / Math.max(0.1, pk.v1L), 0),
      totalBolusMass: prev.totalBolusMass + safeDose,
    },
  };
}

export function stepPharmacology(
  prev: PharmacologyState,
  patient: PatientProfile,
  derived: PatientDerived,
  dtSec: number
): PharmacologyState {
  const next = {} as PharmacologyState;

  for (const drugId of DRUG_ORDER) {
    const def = DRUG_REGISTRY[drugId];
    const d = prev[drugId];
    const r = toRatesPerSec(def.pk(patient, derived));
    const infPerSec = infusionMassPerSec(def, d, patient);

    // Fast path when drug is completely absent
    if (infPerSec === 0 && d.a1Mass === 0 && d.a2Mass === 0 && d.a3Mass === 0 && d.ceConc === 0) {
      next[drugId] = d;
      continue;
    }

    const y0: CompartmentVec = {
      a1: d.a1Mass,
      a2: d.a2Mass,
      a3: d.a3Mass,
      ce: d.ceConc,
    };

    // Classic 4th-order Runge-Kutta (RK4)
    const k1 = deriv(y0, r, infPerSec);
    const k2 = deriv(addScaled(y0, k1, dtSec * 0.5), r, infPerSec);
    const k3 = deriv(addScaled(y0, k2, dtSec * 0.5), r, infPerSec);
    const k4 = deriv(addScaled(y0, k3, dtSec), r, infPerSec);

    const a1Mass = Math.max(
      0,
      sanitizeFinite(y0.a1 + (dtSec / 6) * (k1.a1 + 2 * k2.a1 + 2 * k3.a1 + k4.a1), 0)
    );
    const a2Mass = Math.max(
      0,
      sanitizeFinite(y0.a2 + (dtSec / 6) * (k1.a2 + 2 * k2.a2 + 2 * k3.a2 + k4.a2), 0)
    );
    const a3Mass = Math.max(
      0,
      sanitizeFinite(y0.a3 + (dtSec / 6) * (k1.a3 + 2 * k2.a3 + 2 * k3.a3 + k4.a3), 0)
    );
    const ceConc = Math.max(
      0,
      sanitizeFinite(y0.ce + (dtSec / 6) * (k1.ce + 2 * k2.ce + 2 * k3.ce + k4.ce), 0)
    );
    const cpConc = Math.max(0, sanitizeFinite(a1Mass / r.v1L, 0));

    next[drugId] = {
      ...d,
      a1Mass,
      a2Mass,
      a3Mass,
      cpConc,
      ceConc,
      totalInfusedMass: d.totalInfusedMass + infPerSec * dtSec,
    };
  }

  return next;
}

function hillResponse(ce: number, ec50: number, hillSlope: number): number {
  if (ce <= 0 || ec50 <= 0) return 0;
  const cePow = Math.pow(ce, hillSlope);
  const ecPow = Math.pow(ec50, hillSlope);
  return cePow / (cePow + ecPow);
}

/**
 * Composes drug effect-site concentrations multiplicatively into channel factors.
 * hypnoticDepthIndex0to100 is derived as 100 * sum(signed Hill terms), clamped 0..100.
 */
export function computeDrugEffects(pharm: PharmacologyState): DrugEffectFactors {
  let svrFactor = 1.0;
  let preloadFactor = 1.0;
  let contractilityFactor = 1.0;
  let baroreflexGainFactor = 1.0;
  let depthSum = 0.0;

  for (const drugId of DRUG_ORDER) {
    const def = DRUG_REGISTRY[drugId];
    const ce = pharm[drugId].ceConc;
    if (ce <= 0) continue;

    for (const spec of def.effects) {
      const h = hillResponse(ce, spec.ec50, spec.hillSlope);
      const mult = Math.max(0.05, 1 + spec.emaxFraction * h);
      switch (spec.channel) {
        case 'svr':
          svrFactor *= mult;
          break;
        case 'preload':
          preloadFactor *= mult;
          break;
        case 'contractility':
          contractilityFactor *= mult;
          break;
        case 'baroreflexGain':
          baroreflexGainFactor *= mult;
          break;
        case 'hypnoticDepth':
          depthSum += spec.emaxFraction * h;
          break;
      }
    }
  }

  return {
    svrFactor: clamp(svrFactor, 0.25, 3.0),
    preloadFactor: clamp(preloadFactor, 0.4, 1.5),
    contractilityFactor: clamp(contractilityFactor, 0.4, 1.5),
    baroreflexGainFactor: clamp(baroreflexGainFactor, 0.05, 1.0),
    hypnoticDepthIndex0to100: clamp(depthSum * 100, 0, 100),
  };
}
