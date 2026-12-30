/**
 * Pure math and unit-conversion utilities for the simulation engine.
 * Zero browser APIs, zero randomness.
 */

export function clamp(value: number, min: number, max: number): number {
  if (!Number.isFinite(value)) return min;
  if (value < min) return min;
  if (value > max) return max;
  return value;
}

export function sanitizeFinite(value: number, fallback: number): number {
  return Number.isFinite(value) ? value : fallback;
}

/**
 * Single named helper converting PK rate constants from min^-1 to s^-1.
 * All published PK constants are stored in min^-1 in /src/data/drugs.ts.
 */
export function perMinToPerSec(ratePerMin: number): number {
  return ratePerMin / 60;
}

/**
 * First-order exponential smoothing step toward target with time constant tauSec.
 * Unconditionally stable for any dt > 0 and tauSec > 0.
 */
export function expApproach(
  current: number,
  target: number,
  tauSec: number,
  dtSec: number
): number {
  if (tauSec <= 0) return target;
  const alpha = Math.exp(-dtSec / tauSec);
  return target + (current - target) * alpha;
}

/**
 * Severinghaus (1979) oxyhemoglobin dissociation curve.
 * Computes SpO2 (%) from PaO2 (mmHg) assuming normal pH 7.40, 37 °C.
 * TODO_VERIFY_SOURCE: Severinghaus 1979, J Appl Physiol 46:599-602.
 */
export function severinghausSpO2Pct(paO2MmHg: number): number {
  const p = clamp(paO2MmHg, 0.1, 700);
  const p3 = p * p * p;
  const satFraction = 1 / (23400 / (p3 + 150 * p) + 1);
  return clamp(satFraction * 100, 0, 100);
}
