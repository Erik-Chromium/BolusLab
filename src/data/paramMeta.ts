/**
 * Runtime-readable parameter audit table mirroring /src/data and PARAMETERS.md.
 * Rendered directly inside the Lab Drawer Model Assumptions & Constants view.
 */

import type { ParamMetaEntry } from '../simulation/types';

export const PARAM_META: ReadonlyArray<ParamMetaEntry> = [
  // Engine & timing
  {
    name: 'DT_SEC',
    value: '0.01',
    unit: 's',
    status: 'placeholder',
    source: 'Internal design choice',
    note: 'Fixed 100 Hz integer-indexed physics clock; waveforms sampled at 200 Hz.',
  },
  {
    name: 'MAX_STEPS_PER_FRAME',
    value: '100',
    unit: 'steps',
    status: 'placeholder',
    source: 'Internal design choice',
    note: 'Prevents runaway catch-up loops after background tab suspension (0.25 s cap).',
  },

  // Patient equations
  {
    name: 'Devine IBW formula',
    value: 'M: 50 + 2.3×(in−60); F: 45.5 + 2.3×(in−60)',
    unit: 'kg',
    status: 'published-model',
    source: 'Devine 1974 (Drug Intell Clin Pharm) — TODO_VERIFY_SOURCE',
    note: 'Used for default Vt (7 mL/kg IBW), dead space, and VCO2 scaling; clamped >= 30 kg.',
  },
  {
    name: 'James LBM formula',
    value: 'M: 1.1W − 128(W/H)²; F: 1.07W − 148(W/H)²',
    unit: 'kg',
    status: 'published-model',
    source: 'James 1976 — UNVERIFIED exact citation; TODO_VERIFY_SOURCE',
    note: 'Used in Schnider propofol clearance; clamped to [0.4·W, W] to prevent extreme-BMI inversion.',
  },

  // Respiratory mechanics
  {
    name: 'Default Resistance (R)',
    value: '10',
    unit: 'cmH2O/L/s',
    status: 'placeholder',
    source: 'Typical intubated adult estimate — TODO_VERIFY_SOURCE',
    note: 'Combined airway + endotracheal tube resistance. Range 1–60.',
  },
  {
    name: 'Default Compliance (C)',
    value: '50',
    unit: 'mL/cmH2O',
    status: 'textbook',
    source: 'Standard respiratory physiology reference — TODO_VERIFY_SOURCE',
    note: 'Total respiratory system static compliance. Range 5–100.',
  },
  {
    name: 'pMaxCmH2O',
    value: '45',
    unit: 'cmH2O',
    status: 'placeholder',
    source: 'Typical ventilator pressure limit — TODO_VERIFY_SOURCE',
    note: 'Truncates inspiratory flow in VCV and caps target Paw in PCV; triggers High Ppeak alarm.',
  },
  {
    name: 'maxLungVolumeMl',
    value: '4500',
    unit: 'mL',
    status: 'placeholder',
    source: 'Numerical safety clamp — TODO_VERIFY_SOURCE',
    note: 'Upper bound on volume above relaxed FRC to guarantee stability at extreme R/C/PEEP.',
  },

  // Gas exchange
  {
    name: 'Barometric / H2O pressure',
    value: '760 / 47',
    unit: 'mmHg',
    status: 'textbook',
    source: 'Sea-level standard atmosphere, 37 °C — TODO_VERIFY_SOURCE',
    note: 'Used in alveolar gas equation PAO2 = FiO2·(760−47) − PaCO2/RQ.',
  },
  {
    name: 'Respiratory Quotient (RQ)',
    value: '0.8',
    unit: 'ratio',
    status: 'textbook',
    source: 'Standard mixed-diet physiology — TODO_VERIFY_SOURCE',
    note: 'Constant; does not vary with metabolic state.',
  },
  {
    name: 'VCO2',
    value: '3.0',
    unit: 'mL/min/kg IBW',
    status: 'placeholder',
    source: 'Resting anesthetized estimate — TODO_VERIFY_SOURCE',
    note: 'CO-dependence of CO2 delivery is not modeled.',
  },
  {
    name: 'Dead space (Vd)',
    value: '2.2',
    unit: 'mL/kg IBW',
    status: 'placeholder',
    source: 'Anatomic + circuit estimate — TODO_VERIFY_SOURCE',
    note: 'Fixed; Bohr dead space changes with PEEP/perfusion are not modeled.',
  },
  {
    name: 'PaCO2−EtCO2 gradient',
    value: '4.0',
    unit: 'mmHg',
    status: 'placeholder',
    source: 'Healthy anesthetized estimate — TODO_VERIFY_SOURCE',
    note: 'Constant offset; single-compartment lung omits true Phase III slope changes.',
  },
  {
    name: 'A−a O2 gradient',
    value: '15.0',
    unit: 'mmHg',
    status: 'placeholder',
    source: 'Simplified shunt approximation — TODO_VERIFY_SOURCE',
    note: 'Fixed; apnea desaturation and FRC/atelectasis effects are not modeled.',
  },
  {
    name: 'tauCo2Sec / tauO2Sec',
    value: '25.0 / 12.0',
    unit: 's',
    status: 'placeholder',
    source: 'Qualitative wash-in/wash-out smoothing — TODO_VERIFY_SOURCE',
    note: 'First-order lags so EtCO2 and SpO2 respond smoothly to vent changes.',
  },
  {
    name: 'Severinghaus O2 curve',
    value: '1/(23400/(P³+150P)+1)',
    unit: 'fraction',
    status: 'published-model',
    source: 'Severinghaus 1979 (J Appl Physiol) — TODO_VERIFY_SOURCE',
    note: 'Assumes pH 7.40, PaCO2/temp shifts on P50 not modeled.',
  },

  // Cardiovascular
  {
    name: 'Baseline HR / SV / SVR / CVP',
    value: '72 bpm / 80 mL / 1250 dyn·s/cm⁵ / 4 mmHg',
    unit: 'mixed',
    status: 'placeholder',
    source: 'Healthy resting adult calibration — TODO_VERIFY_SOURCE',
    note: 'Yields resting SV ≈ 73 mL, CO ≈ 5.3 L/min, BP ≈ 116/74 (MAP 88) at default vent.',
  },
  {
    name: 'kPreloadPerCmH2O',
    value: '0.012',
    unit: '1/cmH2O',
    status: 'placeholder',
    source: 'Heart–lung coupling approximation — TODO_VERIFY_SOURCE',
    note: 'Linearly reduces preload target with mean airway pressure; smoothed with 4 s lag.',
  },
  {
    name: 'preloadExponentAlpha',
    value: '0.75',
    unit: 'dimensionless',
    status: 'placeholder',
    source: 'Concave Frank–Starling approximation — TODO_VERIFY_SOURCE',
    note: 'SV = SV_base · preload^alpha · contractility.',
  },
  {
    name: 'arterialComplianceMlPerMmHg',
    value: '1.75',
    unit: 'mL/mmHg',
    status: 'placeholder',
    source: 'Calibration for ~42 mmHg pulse pressure — TODO_VERIFY_SOURCE',
    note: 'PP = SV / C_art; DBP = MAP − PP/3; SBP = DBP + PP.',
  },
  {
    name: 'Baroreflex HR / SVR gains',
    value: '0.7 bpm/mmHg, 0.012 /mmHg',
    unit: 'mixed',
    status: 'placeholder',
    source: 'Qualitative reflex calibration — TODO_VERIFY_SOURCE',
    note: 'Acts on prior-step MAP to avoid algebraic loops. HR lag 2 s, SVR lag 6 s.',
  },

  // Pharmacology — Propofol
  {
    name: 'Propofol PK (Schnider)',
    value: 'V1=4.27 L, V2=18.9−0.391(age−53), V3=238 L, ke0=0.456/min',
    unit: 'L, L/min, min⁻¹',
    status: 'published-model',
    source: 'Schnider et al. 1998/1999 (Anesthesiology) — TODO_VERIFY_SOURCE',
    note: 'Weight/age/height/LBM-adjusted 3-compartment model. Converted to s⁻¹ at solver entry.',
  },
  {
    name: 'Propofol PD (SVR / Preload / Contractility / Baro)',
    value: 'EC50 3.0–4.0 mcg/mL; Emax −38%/−12%/−15%/−60%',
    unit: 'mcg/mL, fraction',
    status: 'placeholder',
    source: 'Qualitative calibration — TODO_VERIFY_SOURCE',
    note: 'Multiplicative channel composition. Never modifies R or C.',
  },
  {
    name: 'Propofol Depth idx (sim)',
    value: 'EC50 2.8 mcg/mL, Hill 2.5',
    unit: '0–100 index',
    status: 'placeholder',
    source: 'Educational depth surrogate — TODO_VERIFY_SOURCE',
    note: 'NOT a BIS monitor value. Derived purely from propofol Ce via Hill curve.',
  },

  // Pharmacology — Phenylephrine
  {
    name: 'Phenylephrine PK',
    value: 'V1=5, V2=12, V3=25 L; CL1=2.0, CL2=1.6, CL3=0.5 L/min (×W/70); ke0=1.2/min',
    unit: 'L, L/min, min⁻¹',
    status: 'placeholder',
    source: 'Simplified 3-compartment pressor placeholder — TODO_VERIFY_SOURCE',
    note: 'Normalized weight-scaled kinetics yielding ng/mL readout.',
  },
  {
    name: 'Phenylephrine PD (SVR)',
    value: 'EC50 12.0 ng/mL, Hill 1.8, Emax +55%',
    unit: 'ng/mL, fraction',
    status: 'placeholder',
    source: 'Qualitative α1 pressor calibration — TODO_VERIFY_SOURCE',
    note: 'Pure vasoconstrictor effect; HR fall arises solely via the baroreflex loop.',
  },
];

export const MODEL_SIMPLIFICATIONS: ReadonlyArray<string> = [
  'Patient is intubated and passively ventilated with zero spontaneous breathing effort.',
  'Single-compartment RC lung omits regional time-constant heterogeneity and true bronchospasm capnogram upslope.',
  'Gas exchange omits CO-dependence of CO2 delivery, apnea desaturation, FRC changes, and pH/temperature shifts on O2 dissociation.',
  'Awareness, nociception, and spontaneous-ventilation depression from propofol are not modeled.',
  'Depth idx (sim) is an educational Hill-curve surrogate from propofol Ce, not a proprietary BIS calculation.',
  'Drug effects compose multiplicatively per physiological channel; synergistic drug interactions are omitted in Phase 1.',
  'All PK/PD and baroreflex constants tagged placeholder require clinical audit before any educational validation claim.',
];
