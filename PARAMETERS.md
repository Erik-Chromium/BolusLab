# PARAMETERS.md — Anesthesia Lab (Phase 1)

> **Educational simulation — simplified models, not for clinical use.**
> Every constant below mirrors `/src/data/physiology.ts`, `/src/data/drugs.ts`, and `/src/data/paramMeta.ts`. Items marked `placeholder` or `TODO_VERIFY_SOURCE` require manual clinical audit. No clinical validation is claimed.

## Status legend
- `textbook`: standard physical or textbook physiological constant.
- `published-model`: coefficient structure drawn from a named published model (exact coefficients still flagged `TODO_VERIFY_SOURCE` until audited against primary papers).
- `placeholder`: order-of-magnitude calibration constant chosen for qualitative physiological realism.

## Simulation clock & numerical clamps
| Parameter | Value | Unit | Status | Source / Note |
| :--- | :--- | :--- | :--- | :--- |
| `DT_SEC` | `0.01` | s | `placeholder` | Fixed 100 Hz integer-indexed physics clock (`stepIndex * DT_SEC`). |
| `WAVEFORM_SAMPLES_PER_STEP` | `2` | samples | `placeholder` | 200 Hz deterministic waveform sampling for crisp QRS complexes. |
| `MAX_FRAME_DELTA_SEC` | `0.25` | s | `placeholder` | Runner catch-up cap after background tab pauses. |
| `MAX_STEPS_PER_FRAME` | `100` | steps | `placeholder` | Caps physics steps executed in any single animation frame. |
| `maxLungVolumeMl` | `4500` | mL | `placeholder` | Numerical safety clamp on lung volume above relaxed FRC (`TODO_VERIFY_SOURCE`). |
| `pMaxCmH2O` | `45` | cmH2O | `placeholder` | High-pressure limit truncating VCV inspiration and capping PCV target Paw (`TODO_VERIFY_SOURCE`). |

## Patient anthropometric equations
| Equation | Formula | Unit | Status | Reference |
| :--- | :--- | :--- | :--- | :--- |
| BMI | `W / (H_m)²` | kg/m² | `textbook` | Standard definition. |
| Ideal Body Weight (Devine) | M: `50 + 2.3 × (H_in − 60)`; F: `45.5 + 2.3 × (H_in − 60)` (min 30) | kg | `published-model` | Devine 1974, *Drug Intell Clin Pharm* — `TODO_VERIFY_SOURCE`. |
| Lean Body Mass (James) | M: `1.1·W − 128·(W/H_cm)²`; F: `1.07·W − 148·(W/H_cm)²` | kg | `published-model` | James 1976 — exact journal citation `UNVERIFIED`; `TODO_VERIFY_SOURCE`. Clamped to `[0.4·W, W]`. |

**Initial state assumptions:** intubated patient, passively ventilated (no spontaneous breathing; RR is machine-controlled), zero drugs on board, baroreflex enabled. Awareness, nociception, and spontaneous-ventilation depression are not modeled.

## Respiratory mechanics (single-compartment RC)
State variable `V` (`lungVolumeMl`) is lung volume above relaxed volume at `0 cmH2O`.
- `Palv = V / C`, `Paw = V / C + R · flow` (`flow > 0` inspiratory).
- `tau = R · (C / 1000)` seconds.
- Exact exponential update `V_next = V_target + (V − V_target) · exp(−DT_SEC / tau)` is used for PCV inspiration and passive expiration so the solver stays stable when `tau < DT_SEC`.

| Parameter | Value | Unit | Status | Note |
| :--- | :--- | :--- | :--- | :--- |
| Default `R` | `10` | cmH2O/L/s | `placeholder` | Range `1–60` (`TODO_VERIFY_SOURCE`). |
| Default `C` | `50` | mL/cmH2O | `textbook` | Range `5–100` (`TODO_VERIFY_SOURCE`). |
| Default `Vt` | `7 × IBW` (nearest 10) | mL | `placeholder` | Range `100–1000` (default 70 kg/175 cm male → `490 mL`). |
| Default `RR` / `PEEP` / `I:E` / `Pause` / `FiO2` | `12` / `5` / `1:2` / `10%` / `0.50` | mixed | `placeholder` | `Pause` is % of `Ti` (VCV only). |

## Gas exchange (simplified)
| Parameter | Value | Unit | Status | Reference / Note |
| :--- | :--- | :--- | :--- | :--- |
| `PB` / `PH2O` | `760` / `47` | mmHg | `textbook` | Sea-level atmosphere at 37 °C (`TODO_VERIFY_SOURCE`). |
| `RQ` | `0.8` | ratio | `textbook` | Constant respiratory quotient (`TODO_VERIFY_SOURCE`). |
| `co2FactorMmHgPerMlPerL` | `0.863` | mmHg·L/mL | `textbook` | Alveolar ventilation equation factor (`TODO_VERIFY_SOURCE`). |
| `vco2MlPerMinPerKgIbw` | `3.0` | mL/min/kg | `placeholder` | CO-dependence of CO2 delivery is **not** modeled (`TODO_VERIFY_SOURCE`). |
| `deadSpaceMlPerKgIbw` | `2.2` | mL/kg | `placeholder` | Fixed anatomic + apparatus dead space (`TODO_VERIFY_SOURCE`). |
| `etCo2GradientMmHg` | `4.0` | mmHg | `placeholder` | Fixed `PaCO2 − EtCO2` gradient (`TODO_VERIFY_SOURCE`). |
| `aAGradientMmHg` | `15.0` | mmHg | `placeholder` | Fixed shunt/A–a gradient; apnea desaturation and FRC not modeled (`TODO_VERIFY_SOURCE`). |
| `tauCo2Sec` / `tauO2Sec` | `25.0` / `12.0` | s | `placeholder` | First-order wash-in/wash-out lags (`TODO_VERIFY_SOURCE`). |
| `PaCO2` clamp | `15–120` | mmHg | `placeholder` | Numerical safety clamp (`TODO_VERIFY_SOURCE`). |
| `PaO2` clamp | `25–700` | mmHg | `placeholder` | Numerical safety clamp (`TODO_VERIFY_SOURCE`). |
| Severinghaus O2 curve | `1 / (23400 / (P³ + 150·P) + 1)` | fraction | `published-model` | Severinghaus 1979, *J Appl Physiol* — `TODO_VERIFY_SOURCE`. pH/temp shifts omitted. |

## Cardiovascular & baroreflex loop
`MAP` is always a derived output (`MAP = CVP + CO · SVR / 80`); drugs and ventilator changes act only through `preload`, `contractility`, `SVR`, `HR`, or baroreflex gain.

| Parameter | Value | Unit | Status | Note |
| :--- | :--- | :--- | :--- | :--- |
| `baselineHrBpm` | `72` | bpm | `placeholder` | Clamp `30–190` (`TODO_VERIFY_SOURCE`). |
| `baselineSvMl` | `80` | mL | `placeholder` | Zero-Paw SV; resting SV ≈ `73 mL` (`TODO_VERIFY_SOURCE`). |
| `baselineSvrDynSecPerCm5` | `1250` | dyn·s/cm⁵ | `placeholder` | Clamp `350–3200` (`TODO_VERIFY_SOURCE`). |
| `cvpMmHg` | `4` | mmHg | `placeholder` | Fixed central venous pressure (`TODO_VERIFY_SOURCE`). |
| `arterialComplianceMlPerMmHg` | `1.75` | mL/mmHg | `placeholder` | `PP = SV / C_art`; `DBP = MAP − PP/3`; `SBP = DBP + PP` (`TODO_VERIFY_SOURCE`). |
| `kPreloadPerCmH2O` | `0.012` | 1/cmH2O | `placeholder` | Heart–lung coupling to mean airway pressure (`TODO_VERIFY_SOURCE`). |
| `preloadExponentAlpha` | `0.75` | ratio | `placeholder` | Frank–Starling curvature `< 1` (`TODO_VERIFY_SOURCE`). |
| `tauPreloadSec` / `tauContractilitySec` | `4.0` / `2.5` | s | `placeholder` | First-order smoothing lags (`TODO_VERIFY_SOURCE`). |
| `tauHrSec` / `tauSvrSec` | `2.0` / `6.0` | s | `placeholder` | Fast HR vs slow SVR baroreflex lags (`TODO_VERIFY_SOURCE`). |
| `baroHrGainBpmPerMmHg` | `0.7` | bpm/mmHg | `placeholder` | One-step delayed MAP error (`TODO_VERIFY_SOURCE`). |
| `baroSvrGainPerMmHg` | `0.012` | /mmHg | `placeholder` | One-step delayed MAP error (`TODO_VERIFY_SOURCE`). |
| `MAP` clamp | `25–220` | mmHg | `placeholder` | Enforces `SBP > DBP > 0` (`TODO_VERIFY_SOURCE`). |

## Pharmacology (3-compartment PK + effect site, RK4)
Rate constants are stored in `min⁻¹` and converted to `s⁻¹` once in `perMinToPerSec()`. Effects compose multiplicatively per physiological channel (`svr`, `preload`, `contractility`, `baroreflexGain`).

### Propofol — Schnider 1998/1999 (`published-model` PK, `placeholder` PD)
Reference: Schnider et al. 1998/1999, *Anesthesiology* — `TODO_VERIFY_SOURCE` for clinical verification of exact coefficients.
- Volumes (L): `V1 = 4.27`, `V2 = max(4.0, 18.9 − 0.391·(age − 53))`, `V3 = 238`.
- Clearances (L/min): `CL1 = max(0.4, 1.89 + 0.0456·(W−77) − 0.0681·(LBM−59) + 0.0264·(H−177))`, `CL2 = max(0.2, 1.29 − 0.024·(age−53))`, `CL3 = 0.836`.
- Effect site: `ke0 = 0.456 min⁻¹`.
- Weight-based boluses and infusions use **total body weight**.
- PD (`placeholder`, `TODO_VERIFY_SOURCE`):
  - `svr`: EC50 `3.0 mcg/mL`, Hill `2.2`, Emax `−0.38`
  - `preload`: EC50 `3.5 mcg/mL`, Hill `1.8`, Emax `−0.12`
  - `contractility`: EC50 `4.0 mcg/mL`, Hill `2.0`, Emax `−0.15`
  - `baroreflexGain`: EC50 `3.0 mcg/mL`, Hill `2.0`, Emax `−0.60`
  - `hypnoticDepth`: EC50 `2.8 mcg/mL`, Hill `2.5`, mapped to `0–100` labeled **"Depth idx (sim)"** (NOT BIS).

### Phenylephrine (`placeholder` PK & PD)
No published reference claimed — `TODO_VERIFY_SOURCE`.
- Weight-scaled (`scale = W / 70`): `V1 = 5.0·s`, `V2 = 12.0·s`, `V3 = 25.0·s` (L); `CL1 = 2.0·s`, `CL2 = 1.6·s`, `CL3 = 0.5·s` (L/min); `ke0 = 1.2 min⁻¹`.
- Output concentration in `ng/mL` (`mcg / L`).
- PD: `svr`: EC50 `12.0 ng/mL`, Hill `1.8`, Emax `+0.55`. HR reduction occurs strictly through the baroreflex.

## Key simplifications (Phase 1)
1. Intubated, passively ventilated patient with no spontaneous breathing effort.
2. Single-compartment RC lung produces only a simplified Phase III capnogram plateau (no true bronchospasm upslope).
3. CO-dependence of CO2 delivery, apnea desaturation, FRC changes, and pH/temperature shifts on SpO2 are omitted.
4. Awareness, analgesia, and synergistic drug interactions are not modeled.
5. `Depth idx (sim)` is an educational Hill-curve surrogate from propofol `Ce`, not a proprietary BIS index.
