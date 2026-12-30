/**
 * Slide-over Lab Drawer:
 * - R and C lung mechanics overrides + Reset to healthy baseline
 * - Run Physics Self-Check (async sequential golden physics invariants)
 * - Read-only Model Assumptions & Constants rendered directly from paramMeta.ts
 */

import { CheckCircle2, Play, RotateCcw, X, XCircle } from 'lucide-react';
import { useState } from 'react';
import { MODEL_SIMPLIFICATIONS, PARAM_META } from '../data/paramMeta';
import { DEFAULT_LUNG_MECHANICS, LUNG_LIMITS } from '../data/physiology';
import type { VerificationReport, VerificationResult } from '../simulation/types';
import { runGoldenPhysicsAsync } from '../simulation/verification/goldenPhysics';
import { useSimStore } from '../store/useSimStore';

export function LabDrawer() {
  const open = useSimStore((s) => s.labDrawerOpen);
  const setOpen = useSimStore((s) => s.setLabDrawerOpen);
  const snapshot = useSimStore((s) => s.snapshot);
  const dispatchEvent = useSimStore((s) => s.dispatchEvent);

  const [checking, setChecking] = useState(false);
  const [progress, setProgress] = useState({ done: 0, total: 8 });
  const [partialResults, setPartialResults] = useState<VerificationResult[]>([]);
  const [report, setReport] = useState<VerificationReport | null>(null);

  if (!open) return null;

  const lung = snapshot.lung;

  const handleRunSelfCheck = async () => {
    setChecking(true);
    setReport(null);
    setPartialResults([]);
    setProgress({ done: 0, total: 8 });

    const rep = await runGoldenPhysicsAsync({
      yieldControl: () => new Promise<void>((resolve) => setTimeout(resolve, 0)),
      nowMs: () => performance.now(),
      timestampLabel: `Run at ${new Date().toLocaleTimeString()}`,
      onProgress: (completed, total, latest) => {
        setProgress({ done: completed, total });
        setPartialResults((prev) => [...prev, latest]);
      },
    });
    setReport(rep);
    setChecking(false);
  };

  const resultsToShow = report ? report.results : partialResults;

  return (
    <div className="fixed inset-0 z-40 flex justify-end bg-black/45">
      <div
        className="flex h-full w-[500px] max-w-[92vw] flex-col border-l border-[#253140] bg-[#11161d] text-xs shadow-2xl"
        role="dialog"
        aria-label="Lab Drawer"
      >
        {/* Header */}
        <div className="flex h-11 shrink-0 items-center justify-between border-b border-[#1e2835] px-4">
          <div>
            <h2 className="text-[13px] font-semibold text-[#f1f5f9]">
              Lab Drawer — Mechanics & Verification
            </h2>
          </div>
          <button
            type="button"
            onClick={() => setOpen(false)}
            className="flex h-7 w-7 items-center justify-center rounded border border-[#263241] text-[#8b99ab] hover:border-[#3b4d63] hover:text-white"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Scrollable body */}
        <div className="flex-1 overflow-y-auto p-4 space-y-5">
          {/* Lung Mechanics Overrides */}
          <section className="space-y-3 rounded border border-[#1e2835] bg-[#0d1218] p-3">
            <div className="flex items-center justify-between">
              <h3 className="text-[12px] font-semibold text-[#e2e8f0]">
                Lung Mechanics Overrides
              </h3>
              <button
                type="button"
                onClick={() =>
                  dispatchEvent({
                    type: 'LUNG_UPDATE',
                    patch: { ...DEFAULT_LUNG_MECHANICS },
                  })
                }
                className="flex items-center gap-1 rounded border border-[#263241] bg-[#151c25] px-2 py-1 text-[10px] text-[#cbd5e1] hover:border-[#3b4d63] hover:text-white"
              >
                <RotateCcw className="h-3 w-3" />
                <span>Reset R/C to healthy baseline</span>
              </button>
            </div>

            <div className="space-y-2.5">
              <div>
                <div className="flex justify-between text-[11px] mb-1">
                  <span className="text-[#94a3b8]">Airway Resistance (R)</span>
                  <span className="font-mono font-semibold tabular text-[#f1f5f9]">
                    {lung.resistanceCmH2OPerLPerSec} cmH₂O/L/s
                  </span>
                </div>
                <input
                  type="range"
                  min={LUNG_LIMITS.resistanceCmH2OPerLPerSec.min}
                  max={LUNG_LIMITS.resistanceCmH2OPerLPerSec.max}
                  step={LUNG_LIMITS.resistanceCmH2OPerLPerSec.step}
                  value={lung.resistanceCmH2OPerLPerSec}
                  onChange={(e) =>
                    dispatchEvent({
                      type: 'LUNG_UPDATE',
                      patch: { resistanceCmH2OPerLPerSec: Number(e.target.value) },
                    })
                  }
                  className="or-slider w-full"
                />
              </div>

              <div>
                <div className="flex justify-between text-[11px] mb-1">
                  <span className="text-[#94a3b8]">Static Compliance (C)</span>
                  <span className="font-mono font-semibold tabular text-[#f1f5f9]">
                    {lung.complianceMlPerCmH2O} mL/cmH₂O
                  </span>
                </div>
                <input
                  type="range"
                  min={LUNG_LIMITS.complianceMlPerCmH2O.min}
                  max={LUNG_LIMITS.complianceMlPerCmH2O.max}
                  step={LUNG_LIMITS.complianceMlPerCmH2O.step}
                  value={lung.complianceMlPerCmH2O}
                  onChange={(e) =>
                    dispatchEvent({
                      type: 'LUNG_UPDATE',
                      patch: { complianceMlPerCmH2O: Number(e.target.value) },
                    })
                  }
                  className="or-slider w-full"
                />
              </div>

              <div className="text-[10px] font-mono tabular text-[#64748b] pt-0.5">
                Time constant τ = R × C = {snapshot.respiratory.tauSec.toFixed(2)} s ·
                3τ = {(snapshot.respiratory.tauSec * 3).toFixed(2)} s
              </div>
            </div>
          </section>

          {/* Physics Self-Check */}
          <section className="space-y-3 rounded border border-[#1e2835] bg-[#0d1218] p-3">
            <div className="flex items-center justify-between gap-2">
              <div>
                <h3 className="text-[12px] font-semibold text-[#e2e8f0]">
                  Golden Physics Self-Check (8 Invariants)
                </h3>
                <p className="text-[10px] text-[#7c8b9e]">
                  Runs headless against the live pure engine; yields between checks.
                </p>
              </div>
              <button
                type="button"
                disabled={checking}
                onClick={handleRunSelfCheck}
                className="flex shrink-0 items-center gap-1.5 rounded border border-cyan-600/70 bg-cyan-950/60 px-2.5 py-1.5 text-[11px] font-medium text-cyan-100 hover:bg-cyan-900/70 disabled:opacity-50"
              >
                <Play className="h-3.5 w-3.5" />
                <span>{checking ? `Running ${progress.done}/${progress.total}` : 'Run Self-Check'}</span>
              </button>
            </div>

            {report && (
              <div
                className={`rounded border px-2.5 py-1.5 text-[11px] font-medium ${
                  report.allPassed
                    ? 'border-emerald-700/70 bg-emerald-950/40 text-emerald-200'
                    : 'border-red-700/70 bg-red-950/40 text-red-200'
                }`}
              >
                {report.allPassed
                  ? `All 8 invariants passed · ${report.timestampLabel}`
                  : `One or more invariants failed · ${report.timestampLabel}`}
              </div>
            )}

            {resultsToShow.length > 0 && (
              <div className="space-y-1.5">
                {resultsToShow.map((res) => (
                  <div
                    key={res.id}
                    className="rounded border border-[#1a222d] bg-[#080b0f] p-2 space-y-1"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-1.5 font-medium text-[#e2e8f0]">
                        {res.passed ? (
                          <CheckCircle2 className="h-3.5 w-3.5 text-emerald-400 shrink-0" />
                        ) : (
                          <XCircle className="h-3.5 w-3.5 text-red-400 shrink-0" />
                        )}
                        <span>{res.name}</span>
                      </div>
                      <span className="font-mono text-[10px] tabular text-[#64748b]">
                        {res.durationMs.toFixed(0)} ms
                      </span>
                    </div>
                    <p className="text-[10px] text-[#7c8b9e]">{res.scenario}</p>
                    <div className="grid grid-cols-1 gap-0.5 font-mono text-[10px] text-[#94a3b8]">
                      {Object.entries(res.measurements).map(([k, v]) => (
                        <div key={k} className="flex justify-between gap-2">
                          <span className="text-[#64748b]">{k}:</span>
                          <span className="tabular text-right text-[#cbd5e1]">{v}</span>
                        </div>
                      ))}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>

          {/* Model Assumptions & Constants */}
          <section className="space-y-3 rounded border border-[#1e2835] bg-[#0d1218] p-3">
            <div>
              <h3 className="text-[12px] font-semibold text-[#e2e8f0]">
                Model Assumptions & Constants
              </h3>
              <p className="text-[10px] text-[#7c8b9e]">
                Read-only runtime view from <code>src/data/paramMeta.ts</code> (mirrors{' '}
                <code>PARAMETERS.md</code>). Items marked <code>placeholder</code> or{' '}
                <code>TODO_VERIFY_SOURCE</code> require manual clinical audit.
              </p>
            </div>

            <ul className="space-y-1 text-[10.5px] text-[#94a3b8] list-disc pl-4">
              {MODEL_SIMPLIFICATIONS.map((line, i) => (
                <li key={i}>{line}</li>
              ))}
            </ul>

            <div className="divide-y divide-[#1a222d] border-t border-[#1e2835]">
              {PARAM_META.map((entry) => {
                const needsAudit =
                  entry.status === 'placeholder' ||
                  entry.source.includes('TODO_VERIFY_SOURCE');
                return (
                  <div key={entry.name} className="py-2 space-y-0.5">
                    <div className="flex items-baseline justify-between gap-2">
                      <span className="font-medium text-[#e2e8f0] text-[11px]">
                        {entry.name}
                      </span>
                      <span
                        className={`text-[10px] font-mono ${
                          entry.status === 'textbook'
                            ? 'text-emerald-400'
                            : entry.status === 'published-model'
                            ? 'text-sky-400'
                            : 'text-amber-400'
                        }`}
                      >
                        {entry.status}
                        {needsAudit ? ' · verify' : ''}
                      </span>
                    </div>
                    <div className="font-mono text-[10.5px] text-[#cbd5e1]">
                      {entry.value}{' '}
                      <span className="text-[#64748b]">({entry.unit})</span>
                    </div>
                    <div className="text-[10px] text-[#7c8b9e]">
                      {entry.source} — {entry.note}
                    </div>
                  </div>
                );
              })}
            </div>
          </section>
        </div>
      </div>
    </div>
  );
}
