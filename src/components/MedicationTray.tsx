/**
 * Right workstation column: compact Propofol and Phenylephrine panels
 * (bolus, infusion Start/Stop/Rate, live Cp/Ce readouts + HTML5 canvas sparkline)
 * above a scrollable timestamped Event Log.
 */

import { useEffect, useRef, useState } from 'react';
import { DRUG_REGISTRY } from '../data/drugs';
import { SPARK_LEN, simRunner } from '../runtime/simulationRunner';
import { useSimStore } from '../store/useSimStore';

interface SparklineProps {
  cpKey: 'propofolCp' | 'phenylCp';
  ceKey: 'propofolCe' | 'phenylCe';
  accent: string;
}

function PkSparkline({ cpKey, ceKey, accent }: SparklineProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const containerRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    const container = containerRef.current;
    if (!canvas || !container) return;

    let width = 260;
    let height = 44;
    let dpr = Math.max(1, window.devicePixelRatio || 1);

    const resize = () => {
      const rect = container.getBoundingClientRect();
      width = Math.max(80, Math.floor(rect.width));
      height = Math.max(36, Math.floor(rect.height));
      dpr = Math.max(1, window.devicePixelRatio || 1);
      canvas.width = Math.floor(width * dpr);
      canvas.height = Math.floor(height * dpr);
      canvas.style.width = `${width}px`;
      canvas.style.height = `${height}px`;
    };
    resize();
    const ro = new ResizeObserver(resize);
    ro.observe(container);

    const ctx = canvas.getContext('2d');
    if (!ctx) {
      ro.disconnect();
      return;
    }

    let rafId = 0;
    const draw = () => {
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, width, height);

      const b = simRunner.buffers;
      const cpArr = b[cpKey];
      const ceArr = b[ceKey];
      const count = b.sparkCount;
      const start = (b.sparkHead - count + SPARK_LEN) % SPARK_LEN;

      // Determine auto scale with gentle floor
      let maxVal = cpKey === 'propofolCp' ? 4 : 15;
      for (let i = 0; i < count; i++) {
        const idx = (start + i) % SPARK_LEN;
        if (cpArr[idx] > maxVal) maxVal = cpArr[idx];
        if (ceArr[idx] > maxVal) maxVal = ceArr[idx];
      }
      maxVal *= 1.1;

      // Baseline rule
      ctx.strokeStyle = 'rgba(148,163,184,0.12)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(0, height - 2);
      ctx.lineTo(width, height - 2);
      ctx.stroke();

      if (count > 1) {
        const drawSeries = (arr: Float32Array, stroke: string, dashed: boolean) => {
          ctx.save();
          ctx.strokeStyle = stroke;
          ctx.lineWidth = 1.5;
          if (dashed) ctx.setLineDash([3, 2]);
          ctx.beginPath();
          for (let i = 0; i < count; i++) {
            const idx = (start + i) % SPARK_LEN;
            const x = (i / Math.max(1, SPARK_LEN - 1)) * width;
            const y = height - 3 - (arr[idx] / maxVal) * (height - 8);
            if (i === 0) ctx.moveTo(x, y);
            else ctx.lineTo(x, y);
          }
          ctx.stroke();
          ctx.restore();
        };
        drawSeries(cpArr, '#94a3b8', true);
        drawSeries(ceArr, accent, false);
      }

      ctx.font = '9px ui-monospace, SFMono-Regular, Menlo, monospace';
      ctx.fillStyle = 'rgba(139,153,171,0.75)';
      ctx.fillText(`max ${maxVal.toFixed(1)}`, 3, 9);
      ctx.fillStyle = '#94a3b8';
      ctx.fillText('-- Cp', width - 66, 9);
      ctx.fillStyle = accent;
      ctx.fillText('— Ce', width - 32, 9);

      rafId = requestAnimationFrame(draw);
    };

    rafId = requestAnimationFrame(draw);
    return () => {
      cancelAnimationFrame(rafId);
      ro.disconnect();
    };
  }, [cpKey, ceKey, accent]);

  return (
    <div
      ref={containerRef}
      className="h-[46px] w-full overflow-hidden rounded border border-[#1a222d] bg-[#080b0f]"
    >
      <canvas ref={canvasRef} className="block w-full h-full" />
    </div>
  );
}

function formatLogTime(sec: number): string {
  const s = Math.max(0, Math.floor(sec));
  const m = Math.floor(s / 60);
  const rem = s % 60;
  return `${String(m).padStart(2, '0')}:${String(rem).padStart(2, '0')}`;
}

export function MedicationTray() {
  const snapshot = useSimStore((s) => s.snapshot);
  const logEntries = useSimStore((s) => s.logEntries);
  const dispatchEvent = useSimStore((s) => s.dispatchEvent);

  const weightKg = snapshot.patient.totalBodyWeightKg;
  const propDef = DRUG_REGISTRY.propofol;
  const phenylDef = DRUG_REGISTRY.phenylephrine;

  const propState = snapshot.pharmacology.propofol;
  const phenylState = snapshot.pharmacology.phenylephrine;

  // Propofol form state
  const [propUnit, setPropUnit] = useState<'mg/kg' | 'mg'>('mg/kg');
  const [propBolusVal, setPropBolusVal] = useState<string>('2');
  const [propInfRate, setPropInfRate] = useState<string>(
    String(propDef.infusionDefaultRate)
  );

  // Phenylephrine form state
  const [phenylBolusVal, setPhenylBolusVal] = useState<string>('100');
  const [phenylInfRate, setPhenylInfRate] = useState<string>(
    String(phenylDef.infusionDefaultRate)
  );

  const parsedProp = Math.max(0, Number(propBolusVal) || 0);
  const computedPropMg =
    propUnit === 'mg/kg'
      ? Math.min(propDef.bolusMaxDose, parsedProp * weightKg)
      : Math.min(propDef.bolusMaxDose, parsedProp);

  const parsedPhenylMcg = Math.min(
    phenylDef.bolusMaxDose,
    Math.max(0, Number(phenylBolusVal) || 0)
  );

  const handlePropBolus = () => {
    if (computedPropMg <= 0) return;
    const inputLabel =
      propUnit === 'mg/kg'
        ? `${parsedProp.toFixed(1)} mg/kg (${computedPropMg.toFixed(0)} mg)`
        : `${computedPropMg.toFixed(0)} mg`;
    dispatchEvent({
      type: 'DRUG_BOLUS',
      drugId: 'propofol',
      doseMass: computedPropMg,
      inputLabel,
    });
  };

  const handlePropInfToggle = () => {
    const rate = Math.min(
      propDef.infusionMaxRate,
      Math.max(0, Number(propInfRate) || 0)
    );
    dispatchEvent({
      type: 'DRUG_INFUSION_SET',
      drugId: 'propofol',
      active: !propState.infusionActive,
      rate,
    });
  };

  const handlePropInfApply = () => {
    const rate = Math.min(
      propDef.infusionMaxRate,
      Math.max(0, Number(propInfRate) || 0)
    );
    if (propState.infusionActive) {
      dispatchEvent({
        type: 'DRUG_INFUSION_SET',
        drugId: 'propofol',
        active: true,
        rate,
      });
    }
  };

  const handlePhenylBolus = () => {
    if (parsedPhenylMcg <= 0) return;
    dispatchEvent({
      type: 'DRUG_BOLUS',
      drugId: 'phenylephrine',
      doseMass: parsedPhenylMcg,
      inputLabel: `${parsedPhenylMcg.toFixed(0)} mcg`,
    });
  };

  const handlePhenylInfToggle = () => {
    const rate = Math.min(
      phenylDef.infusionMaxRate,
      Math.max(0, Number(phenylInfRate) || 0)
    );
    dispatchEvent({
      type: 'DRUG_INFUSION_SET',
      drugId: 'phenylephrine',
      active: !phenylState.infusionActive,
      rate,
    });
  };

  const handlePhenylInfApply = () => {
    const rate = Math.min(
      phenylDef.infusionMaxRate,
      Math.max(0, Number(phenylInfRate) || 0)
    );
    if (phenylState.infusionActive) {
      dispatchEvent({
        type: 'DRUG_INFUSION_SET',
        drugId: 'phenylephrine',
        active: true,
        rate,
      });
    }
  };

  return (
    <aside className="flex w-[348px] shrink-0 flex-col gap-2 min-h-0">
      {/* Propofol Panel */}
      <div className="shrink-0 rounded border border-[#1e2835] bg-[#11161d] p-2.5 flex flex-col gap-2">
        <div className="flex items-baseline justify-between">
          <div className="flex items-baseline gap-1.5">
            <span className="text-[12px] font-semibold text-[#c4b5fd]">
              Propofol
            </span>
            <span className="text-[10px] text-[#64748b]">Schnider PK · TBW</span>
          </div>
          <div className="flex items-baseline gap-2.5 font-mono text-[11px] tabular">
            <span className="text-[#94a3b8]">
              Cp <strong className="text-[#e2e8f0]">{propState.cpConc.toFixed(2)}</strong>
            </span>
            <span className="text-[#a78bfa]">
              Ce <strong className="text-[#ddd6fe]">{propState.ceConc.toFixed(2)}</strong>
            </span>
            <span className="text-[9px] text-[#64748b]">mcg/mL</span>
          </div>
        </div>

        <PkSparkline cpKey="propofolCp" ceKey="propofolCe" accent="#a78bfa" />

        {/* Bolus row */}
        <div className="flex items-center gap-1.5">
          <div className="flex rounded border border-[#253140] bg-[#080b0f] p-0.5 shrink-0">
            {(['mg/kg', 'mg'] as const).map((u) => (
              <button
                key={u}
                type="button"
                onClick={() => {
                  setPropUnit(u);
                  setPropBolusVal(u === 'mg/kg' ? '2' : String(Math.round(2 * weightKg)));
                }}
                className={`rounded-sm px-1.5 py-0.5 text-[10px] font-medium transition-colors ${
                  propUnit === u
                    ? 'bg-violet-700/70 text-white'
                    : 'text-[#7c8b9e] hover:text-[#e2e8f0]'
                }`}
              >
                {u}
              </button>
            ))}
          </div>
          <input
            type="number"
            min={0}
            step={propUnit === 'mg/kg' ? 0.5 : 10}
            value={propBolusVal}
            onChange={(e) => setPropBolusVal(e.target.value)}
            className="h-7 w-16 rounded border border-[#253140] bg-[#080b0f] px-2 font-mono text-[12px] tabular text-[#f1f5f9] focus:border-violet-500 focus:outline-none"
          />
          <button
            type="button"
            onClick={handlePropBolus}
            className="h-7 flex-1 rounded border border-violet-600/70 bg-violet-950/60 px-2 text-[11px] font-medium text-violet-100 hover:bg-violet-900/70 transition-colors whitespace-nowrap"
          >
            Give {computedPropMg.toFixed(0)} mg
          </button>
        </div>

        {/* Infusion row */}
        <div className="flex items-center gap-1.5">
          <span className="text-[10px] text-[#7c8b9e] shrink-0">Inf</span>
          <input
            type="number"
            min={0}
            max={propDef.infusionMaxRate}
            step={10}
            value={propInfRate}
            onChange={(e) => setPropInfRate(e.target.value)}
            onBlur={handlePropInfApply}
            className="h-7 w-16 rounded border border-[#253140] bg-[#080b0f] px-2 font-mono text-[12px] tabular text-[#f1f5f9] focus:border-violet-500 focus:outline-none"
          />
          <span className="text-[10px] text-[#64748b] shrink-0">mcg/kg/min</span>
          <button
            type="button"
            onClick={handlePropInfToggle}
            className={`ml-auto h-7 rounded border px-2.5 text-[11px] font-medium transition-colors whitespace-nowrap ${
              propState.infusionActive
                ? 'border-amber-600/80 bg-amber-950/60 text-amber-200 hover:bg-amber-900/60'
                : 'border-[#2b3849] bg-[#18222e] text-[#cbd5e1] hover:bg-[#223041]'
            }`}
          >
            {propState.infusionActive ? 'Stop' : 'Start'}
          </button>
        </div>
      </div>

      {/* Phenylephrine Panel */}
      <div className="shrink-0 rounded border border-[#1e2835] bg-[#11161d] p-2.5 flex flex-col gap-2">
        <div className="flex items-baseline justify-between">
          <div className="flex items-baseline gap-1.5">
            <span className="text-[12px] font-semibold text-rose-300">
              Phenylephrine
            </span>
            <span className="text-[10px] text-[#64748b]">α₁ Pressor</span>
          </div>
          <div className="flex items-baseline gap-2.5 font-mono text-[11px] tabular">
            <span className="text-[#94a3b8]">
              Cp <strong className="text-[#e2e8f0]">{phenylState.cpConc.toFixed(1)}</strong>
            </span>
            <span className="text-rose-400">
              Ce <strong className="text-rose-200">{phenylState.ceConc.toFixed(1)}</strong>
            </span>
            <span className="text-[9px] text-[#64748b]">ng/mL</span>
          </div>
        </div>

        <PkSparkline cpKey="phenylCp" ceKey="phenylCe" accent="#fb7185" />

        {/* Bolus row */}
        <div className="flex items-center gap-1.5">
          <span className="text-[10px] text-[#7c8b9e] shrink-0">Bolus</span>
          <input
            type="number"
            min={0}
            max={phenylDef.bolusMaxDose}
            step={25}
            value={phenylBolusVal}
            onChange={(e) => setPhenylBolusVal(e.target.value)}
            className="h-7 w-16 rounded border border-[#253140] bg-[#080b0f] px-2 font-mono text-[12px] tabular text-[#f1f5f9] focus:border-rose-500 focus:outline-none"
          />
          <span className="text-[10px] text-[#64748b] shrink-0">mcg</span>
          <button
            type="button"
            onClick={handlePhenylBolus}
            className="ml-auto h-7 rounded border border-rose-700/70 bg-rose-950/60 px-3 text-[11px] font-medium text-rose-100 hover:bg-rose-900/70 transition-colors whitespace-nowrap"
          >
            Give {parsedPhenylMcg.toFixed(0)} mcg
          </button>
        </div>

        {/* Infusion row */}
        <div className="flex items-center gap-1.5">
          <span className="text-[10px] text-[#7c8b9e] shrink-0">Inf</span>
          <input
            type="number"
            min={0}
            max={phenylDef.infusionMaxRate}
            step={10}
            value={phenylInfRate}
            onChange={(e) => setPhenylInfRate(e.target.value)}
            onBlur={handlePhenylInfApply}
            className="h-7 w-16 rounded border border-[#253140] bg-[#080b0f] px-2 font-mono text-[12px] tabular text-[#f1f5f9] focus:border-rose-500 focus:outline-none"
          />
          <span className="text-[10px] text-[#64748b] shrink-0">mcg/min</span>
          <button
            type="button"
            onClick={handlePhenylInfToggle}
            className={`ml-auto h-7 rounded border px-2.5 text-[11px] font-medium transition-colors whitespace-nowrap ${
              phenylState.infusionActive
                ? 'border-amber-600/80 bg-amber-950/60 text-amber-200 hover:bg-amber-900/60'
                : 'border-[#2b3849] bg-[#18222e] text-[#cbd5e1] hover:bg-[#223041]'
            }`}
          >
            {phenylState.infusionActive ? 'Stop' : 'Start'}
          </button>
        </div>
      </div>

      {/* Scrollable Timestamped Event Log */}
      <div className="flex flex-1 min-h-0 flex-col rounded border border-[#1e2835] bg-[#11161d] overflow-hidden">
        <div className="flex shrink-0 items-center justify-between border-b border-[#1a222d] px-2.5 py-1.5">
          <span className="text-[11px] font-semibold text-[#cbd5e1]">
            Event Log
          </span>
          <span className="font-mono text-[10px] tabular text-[#64748b]">
            {logEntries.length} entries
          </span>
        </div>
        <div className="flex-1 min-h-0 overflow-y-auto px-2.5 py-1.5 font-mono text-[10.5px] leading-relaxed">
          {logEntries.map((entry) => {
            const color =
              entry.kind === 'alarm'
                ? entry.severity === 'critical'
                  ? 'text-red-300'
                  : 'text-amber-300'
                : entry.kind === 'drug'
                ? 'text-violet-300'
                : entry.kind === 'vent'
                ? 'text-sky-300'
                : entry.kind === 'lab'
                ? 'text-emerald-300'
                : 'text-[#8b99ab]';
            return (
              <div
                key={entry.id}
                className="flex gap-2 border-b border-[#161e27] py-1 last:border-b-0"
              >
                <span className="shrink-0 tabular text-[#5c6b7e]">
                  {formatLogTime(entry.simTimeSec)}
                </span>
                <span className={color}>{entry.message}</span>
              </div>
            );
          })}
        </div>
      </div>
    </aside>
  );
}
