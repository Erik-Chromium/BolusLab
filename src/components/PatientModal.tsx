/**
 * Patient Setup Modal (editing patient creates a new initial state and resets the sim).
 */

import { X } from 'lucide-react';
import { useEffect, useState } from 'react';
import {
  computePatientDerived,
  PATIENT_LIMITS,
  roundToNearest10,
} from '../data/physiology';
import type { PatientProfile, Sex } from '../simulation/types';
import { useSimStore } from '../store/useSimStore';

export function PatientModal() {
  const open = useSimStore((s) => s.patientModalOpen);
  const setOpen = useSimStore((s) => s.setPatientModalOpen);
  const current = useSimStore((s) => s.snapshot.patient);
  const applyPatientSetup = useSimStore((s) => s.applyPatientSetup);

  const [age, setAge] = useState(String(current.ageYears));
  const [sex, setSex] = useState<Sex>(current.sex);
  const [weight, setWeight] = useState(String(current.totalBodyWeightKg));
  const [height, setHeight] = useState(String(current.heightCm));
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (open) {
      setAge(String(current.ageYears));
      setSex(current.sex);
      setWeight(String(current.totalBodyWeightKg));
      setHeight(String(current.heightCm));
      setError(null);
    }
  }, [open, current]);

  if (!open) return null;

  const numAge = Number(age);
  const numWeight = Number(weight);
  const numHeight = Number(height);

  const valid =
    Number.isFinite(numAge) &&
    numAge >= PATIENT_LIMITS.ageYears.min &&
    numAge <= PATIENT_LIMITS.ageYears.max &&
    Number.isFinite(numWeight) &&
    numWeight >= PATIENT_LIMITS.totalBodyWeightKg.min &&
    numWeight <= PATIENT_LIMITS.totalBodyWeightKg.max &&
    Number.isFinite(numHeight) &&
    numHeight >= PATIENT_LIMITS.heightCm.min &&
    numHeight <= PATIENT_LIMITS.heightCm.max;

  const preview: PatientProfile | null = valid
    ? {
        ageYears: Math.round(numAge),
        sex,
        totalBodyWeightKg: numWeight,
        heightCm: numHeight,
      }
    : null;
  const derived = preview ? computePatientDerived(preview) : null;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!preview) {
      setError('Enter values within the allowed physiological bounds.');
      return;
    }
    applyPatientSetup(preview);
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4">
      <form
        onSubmit={handleSubmit}
        role="dialog"
        aria-label="Patient Setup"
        className="w-full max-w-md rounded border border-[#253140] bg-[#11161d] text-xs shadow-2xl"
      >
        <div className="flex items-center justify-between border-b border-[#1e2835] px-4 py-3">
          <h2 className="text-[13px] font-semibold text-[#f1f5f9]">
            Patient Setup
          </h2>
          <button
            type="button"
            onClick={() => setOpen(false)}
            className="flex h-6 w-6 items-center justify-center rounded text-[#8b99ab] hover:text-white"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="space-y-3 p-4">
          <p className="rounded border border-amber-800/60 bg-amber-950/30 px-2.5 py-1.5 text-[11px] text-amber-200">
            Applying a new patient resets the simulation clock, clears events, and
            recalculates default Vt (7 mL/kg Devine IBW).
          </p>

          <div className="grid grid-cols-2 gap-3">
            <label className="space-y-1">
              <span className="text-[#94a3b8]">
                Age ({PATIENT_LIMITS.ageYears.min}–{PATIENT_LIMITS.ageYears.max} y)
              </span>
              <input
                type="number"
                value={age}
                onChange={(e) => setAge(e.target.value)}
                className="h-8 w-full rounded border border-[#253140] bg-[#080b0f] px-2.5 font-mono text-[12px] tabular text-[#f1f5f9] focus:border-cyan-500 focus:outline-none"
              />
            </label>

            <label className="space-y-1">
              <span className="text-[#94a3b8]">Sex</span>
              <div className="grid h-8 grid-cols-2 gap-1 rounded border border-[#253140] bg-[#080b0f] p-0.5">
                {(['male', 'female'] as const).map((s) => (
                  <button
                    key={s}
                    type="button"
                    onClick={() => setSex(s)}
                    className={`rounded-sm text-[11px] font-medium capitalize transition-colors ${
                      sex === s
                        ? 'bg-[#253345] text-white'
                        : 'text-[#7c8b9e] hover:text-[#e2e8f0]'
                    }`}
                  >
                    {s}
                  </button>
                ))}
              </div>
            </label>

            <label className="space-y-1">
              <span className="text-[#94a3b8]">
                Weight ({PATIENT_LIMITS.totalBodyWeightKg.min}–
                {PATIENT_LIMITS.totalBodyWeightKg.max} kg TBW)
              </span>
              <input
                type="number"
                step="0.5"
                value={weight}
                onChange={(e) => setWeight(e.target.value)}
                className="h-8 w-full rounded border border-[#253140] bg-[#080b0f] px-2.5 font-mono text-[12px] tabular text-[#f1f5f9] focus:border-cyan-500 focus:outline-none"
              />
            </label>

            <label className="space-y-1">
              <span className="text-[#94a3b8]">
                Height ({PATIENT_LIMITS.heightCm.min}–
                {PATIENT_LIMITS.heightCm.max} cm)
              </span>
              <input
                type="number"
                value={height}
                onChange={(e) => setHeight(e.target.value)}
                className="h-8 w-full rounded border border-[#253140] bg-[#080b0f] px-2.5 font-mono text-[12px] tabular text-[#f1f5f9] focus:border-cyan-500 focus:outline-none"
              />
            </label>
          </div>

          {derived && (
            <div className="grid grid-cols-4 gap-2 rounded border border-[#1e2835] bg-[#080b0f] p-2.5 font-mono text-center">
              <div>
                <div className="text-[9px] text-[#64748b]">BMI</div>
                <div className="text-[12px] font-semibold tabular text-[#e2e8f0]">
                  {derived.bmiKgPerM2.toFixed(1)}
                </div>
              </div>
              <div>
                <div className="text-[9px] text-[#64748b]">IBW (Devine)</div>
                <div className="text-[12px] font-semibold tabular text-[#e2e8f0]">
                  {derived.idealBodyWeightKg.toFixed(1)} kg
                </div>
              </div>
              <div>
                <div className="text-[9px] text-[#64748b]">LBM (James)</div>
                <div className="text-[12px] font-semibold tabular text-[#e2e8f0]">
                  {derived.leanBodyMassKg.toFixed(1)} kg
                </div>
              </div>
              <div>
                <div className="text-[9px] text-[#64748b]">Default Vt</div>
                <div className="text-[12px] font-semibold tabular text-amber-300">
                  {roundToNearest10(7 * derived.idealBodyWeightKg)} mL
                </div>
              </div>
            </div>
          )}

          {error && <p className="text-[11px] text-red-400">{error}</p>}
        </div>

        <div className="flex justify-end gap-2 border-t border-[#1e2835] px-4 py-2.5">
          <button
            type="button"
            onClick={() => setOpen(false)}
            className="h-7 rounded border border-[#263241] bg-[#151c25] px-3 text-[11px] text-[#cbd5e1] hover:text-white"
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={!valid}
            className="h-7 rounded border border-cyan-600/70 bg-cyan-950/70 px-3 text-[11px] font-medium text-cyan-100 hover:bg-cyan-900/70 disabled:opacity-40"
          >
            Apply & Reset Simulation
          </button>
        </div>
      </form>
    </div>
  );
}
