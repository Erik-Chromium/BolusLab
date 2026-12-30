import { describe, expect, it } from 'vitest';
import { runGoldenPhysicsSync } from '../src/simulation/verification/goldenPhysics';

describe('Anesthesia Lab golden physics invariants', () => {
  const report = runGoldenPhysicsSync();

  for (const result of report.results) {
    it(result.name, () => {
      expect(result.passed, `${result.details} | ${JSON.stringify(result.measurements)}`).toBe(
        true
      );
    });
  }
});
