/**
 * Typed drug registry for Phase 1.
 * Adding a new drug requires one definition entry here with no solver changes.
 * All PK volumes are in L and rate constants are in min^-1.
 */

import type { DrugDefinition, DrugId, PatientDerived, PatientProfile } from '../simulation/types';

// Propofol — Schnider 1998 3-compartment PK model + ke0 (Schnider 1999)
// TODO_VERIFY_SOURCE: Verify exact Schnider 1998/1999 covariates and PD EC50/Hill values clinically.
export const PROPOFOL_DEFINITION: DrugDefinition = {
  id: 'propofol',
  displayName: 'Propofol',
  doseUnit: 'mg', // mg / L === mcg / mL directly
  concentrationUnit: 'mcg/mL',
  bolusDefaultDose: 140,
  bolusMaxDose: 500,
  infusionRateUnit: 'mcg/kg/min',
  infusionDefaultRate: 100,
  infusionMaxRate: 300,
  usesWeightForInfusion: true,
  pk: (patient: PatientProfile, derived: PatientDerived) => {
    const age = patient.ageYears;
    const w = patient.totalBodyWeightKg;
    const h = patient.heightCm;
    const lbm = derived.leanBodyMassKg;

    // Published Schnider 1998 covariate equations (L, L/min) // TODO_VERIFY_SOURCE
    const v1L = 4.27;
    const v2L = Math.max(4.0, 18.9 - 0.391 * (age - 53));
    const v3L = 238.0;

    const cl1LPerMin = Math.max(
      0.4,
      1.89 + 0.0456 * (w - 77) - 0.0681 * (lbm - 59) + 0.0264 * (h - 177)
    );
    const cl2LPerMin = Math.max(0.2, 1.29 - 0.024 * (age - 53));
    const cl3LPerMin = 0.836;

    return {
      v1L,
      v2L,
      v3L,
      k10PerMin: cl1LPerMin / v1L,
      k12PerMin: cl2LPerMin / v1L,
      k13PerMin: cl3LPerMin / v1L,
      k21PerMin: cl2LPerMin / v2L,
      k31PerMin: cl3LPerMin / v3L,
      ke0PerMin: 0.456, // Schnider 1999 // TODO_VERIFY_SOURCE
    };
  },
  // Placeholder Hill PD parameters (TODO_VERIFY_SOURCE)
  effects: [
    { channel: 'svr', ec50: 3.0, hillSlope: 2.2, emaxFraction: -0.38 },
    { channel: 'preload', ec50: 3.5, hillSlope: 1.8, emaxFraction: -0.12 },
    { channel: 'contractility', ec50: 4.0, hillSlope: 2.0, emaxFraction: -0.15 },
    { channel: 'baroreflexGain', ec50: 3.0, hillSlope: 2.0, emaxFraction: -0.60 },
    { channel: 'hypnoticDepth', ec50: 2.8, hillSlope: 2.5, emaxFraction: 1.0 },
  ],
};

// Phenylephrine — Simplified weight-scaled 3-compartment placeholder PK/PD
// TODO_VERIFY_SOURCE: Placeholder PK model calibrated for qualitative α1 pressor response.
export const PHENYLEPHRINE_DEFINITION: DrugDefinition = {
  id: 'phenylephrine',
  displayName: 'Phenylephrine',
  doseUnit: 'mcg', // mcg / L === ng / mL directly
  concentrationUnit: 'ng/mL',
  bolusDefaultDose: 100,
  bolusMaxDose: 500,
  infusionRateUnit: 'mcg/min',
  infusionDefaultRate: 40,
  infusionMaxRate: 200,
  usesWeightForInfusion: false,
  pk: (patient: PatientProfile, _derived: PatientDerived) => {
    const scale = patient.totalBodyWeightKg / 70;
    const v1L = 5.0 * scale;
    const v2L = 12.0 * scale;
    const v3L = 25.0 * scale;
    const cl1LPerMin = 2.0 * scale;
    const cl2LPerMin = 1.6 * scale;
    const cl3LPerMin = 0.5 * scale;

    return {
      v1L,
      v2L,
      v3L,
      k10PerMin: cl1LPerMin / v1L,
      k12PerMin: cl2LPerMin / v1L,
      k13PerMin: cl3LPerMin / v1L,
      k21PerMin: cl2LPerMin / v2L,
      k31PerMin: cl3LPerMin / v3L,
      ke0PerMin: 1.2, // Rapid α1 onset (placeholder) // TODO_VERIFY_SOURCE
    };
  },
  // Placeholder Hill PD parameters (TODO_VERIFY_SOURCE)
  effects: [
    { channel: 'svr', ec50: 12.0, hillSlope: 1.8, emaxFraction: 0.55 },
  ],
};

export const DRUG_REGISTRY: Record<DrugId, DrugDefinition> = {
  propofol: PROPOFOL_DEFINITION,
  phenylephrine: PHENYLEPHRINE_DEFINITION,
};

export const DRUG_ORDER: ReadonlyArray<DrugId> = ['propofol', 'phenylephrine'];
