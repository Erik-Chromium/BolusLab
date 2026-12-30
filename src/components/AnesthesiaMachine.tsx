/**
 * Anesthesia Machine panel: VCV/PCV mode switch, ventilator parameter controls,
 * 3 stacked ventilator canvases (Pressure, Flow, Volume), and measured strip.
 */

import { IE_RATIOS, VENT_LIMITS } from '../data/physiology';
import type { IERatioId } from '../simulation/types';
import { useSimStore } from '../store/useSimStore';
import { SweepCanvas } from './SweepCanvas';

interface ParamSliderProps {
  label: string;
  value: number;
  display: string;
  min: number;
  max: number;
  step: number;
  disabled?: boolean;
  onChange: (val: number) => void;
}

function ParamSlider({
  label,
  value,
  display,
  min,
  max,
  step,
  disabled = false,
  onChange,
}: ParamSliderProps) {
  return (
    <div
      className={`flex flex-col justify-between gap-1 rounded border border-[#1e2835] bg-[#0d1218] px-2 py-1.5 min-w-0 ${
        disabled ? 'opacity-45' : ''
      }`}
    >
      <div className="flex items-baseline justify-between gap-1">
        <span className="text-[10px] text-[#8b99ab] whitespace-nowrap">{label}</span>
        <span className="font-mono text-[12px] font-semibold tabular text-[#f1f5f9] whitespace-nowrap">
          {display}
        </span>
      </div>
      <input
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        disabled={disabled}
        onChange={(e) => onChange(Number(e.target.value))}
        className="or-slider w-full"
      />
    </div>
  );
}

export function AnesthesiaMachine() {
  const snapshot = useSimStore((s) => s.snapshot);
  const dispatchEvent = useSimStore((s) => s.dispatchEvent);
  const alarms = useSimStore((s) => s.alarms);

  const vent = snapshot.vent;
  const resp = snapshot.respiratory;
  const lung = snapshot.lung;

  const pPeakAlarm = alarms.some((a) => a.id === 'HIGH_PPEAK' && a.active);
  const autoPeepAlarm = alarms.some((a) => a.id === 'AUTO_PEEP' && a.active);

  const updateVent = (patch: Partial<typeof vent>) => {
    dispatchEvent({ type: 'VENT_UPDATE', patch });
  };

  return (
    <section
      aria-label="Anesthesia Machine"
      className="flex flex-[46] min-h-0 flex-col overflow-hidden rounded border border-[#1e2835] bg-[#11161d]"
    >
      {/* Top control bar */}
      <div className="grid shrink-0 grid-cols-7 gap-1.5 border-b border-[#1e2835] bg-[#11161d] p-1.5">
        {/* Mode switch */}
        <div className="flex flex-col justify-between gap-1 rounded border border-[#1e2835] bg-[#0d1218] px-2 py-1.5">
          <span className="text-[10px] text-[#8b99ab]">Mode</span>
          <div className="grid grid-cols-2 gap-0.5 rounded bg-[#080b0f] p-0.5">
            {(['VCV', 'PCV'] as const).map((m) => (
              <button
                key={m}
                type="button"
                onClick={() => updateVent({ mode: m })}
                className={`rounded-sm py-0.5 text-[10px] font-semibold transition-colors ${
                  vent.mode === m
                    ? 'bg-amber-600/80 text-white'
                    : 'text-[#7c8b9e] hover:text-[#e2e8f0]'
                }`}
              >
                {m}
              </button>
            ))}
          </div>
        </div>

        {/* Vt (VCV) or ΔP_insp (PCV) */}
        {vent.mode === 'VCV' ? (
          <ParamSlider
            label="Vt"
            value={vent.tidalVolumeMl}
            display={`${vent.tidalVolumeMl} mL`}
            min={VENT_LIMITS.tidalVolumeMl.min}
            max={VENT_LIMITS.tidalVolumeMl.max}
            step={VENT_LIMITS.tidalVolumeMl.step}
            onChange={(v) => updateVent({ tidalVolumeMl: v })}
          />
        ) : (
          <ParamSlider
            label="ΔP insp"
            value={vent.deltaPInspCmH2O}
            display={`${vent.deltaPInspCmH2O} cmH₂O`}
            min={VENT_LIMITS.deltaPInspCmH2O.min}
            max={VENT_LIMITS.deltaPInspCmH2O.max}
            step={VENT_LIMITS.deltaPInspCmH2O.step}
            onChange={(v) => updateVent({ deltaPInspCmH2O: v })}
          />
        )}

        <ParamSlider
          label="RR"
          value={vent.respiratoryRateBpm}
          display={`${vent.respiratoryRateBpm}/min`}
          min={VENT_LIMITS.respiratoryRateBpm.min}
          max={VENT_LIMITS.respiratoryRateBpm.max}
          step={VENT_LIMITS.respiratoryRateBpm.step}
          onChange={(v) => updateVent({ respiratoryRateBpm: v })}
        />

        <ParamSlider
          label="PEEP"
          value={vent.peepSetCmH2O}
          display={`${vent.peepSetCmH2O} cmH₂O`}
          min={VENT_LIMITS.peepSetCmH2O.min}
          max={VENT_LIMITS.peepSetCmH2O.max}
          step={VENT_LIMITS.peepSetCmH2O.step}
          onChange={(v) => updateVent({ peepSetCmH2O: v })}
        />

        {/* I:E Ratio */}
        <div className="flex flex-col justify-between gap-1 rounded border border-[#1e2835] bg-[#0d1218] px-2 py-1.5">
          <span className="text-[10px] text-[#8b99ab]">I:E Ratio</span>
          <select
            value={vent.ieRatio}
            onChange={(e) => updateVent({ ieRatio: e.target.value as IERatioId })}
            className="h-[22px] w-full rounded border border-[#253140] bg-[#080b0f] px-1.5 font-mono text-[11px] font-semibold text-[#f1f5f9] focus:border-cyan-500 focus:outline-none"
          >
            {IE_RATIOS.map((opt) => (
              <option key={opt.id} value={opt.id}>
                {opt.label}
              </option>
            ))}
          </select>
        </div>

        <ParamSlider
          label="Pause (VCV)"
          value={vent.inspPausePct}
          display={`${vent.inspPausePct}%`}
          min={VENT_LIMITS.inspPausePct.min}
          max={VENT_LIMITS.inspPausePct.max}
          step={VENT_LIMITS.inspPausePct.step}
          disabled={vent.mode !== 'VCV'}
          onChange={(v) => updateVent({ inspPausePct: v })}
        />

        <ParamSlider
          label="FiO₂"
          value={vent.fiO2Fraction}
          display={`${(vent.fiO2Fraction * 100).toFixed(0)}%`}
          min={VENT_LIMITS.fiO2Fraction.min}
          max={VENT_LIMITS.fiO2Fraction.max}
          step={VENT_LIMITS.fiO2Fraction.step}
          onChange={(v) => updateVent({ fiO2Fraction: Number(v.toFixed(2)) })}
        />
      </div>

      {/* 3 stacked ventilator canvases */}
      <div className="flex flex-1 min-h-0 flex-col">
        <SweepCanvas
          bufferKey="paw"
          domain="vent"
          label="Paw"
          unit="cmH₂O"
          color="#f59e0b"
          minVal={0}
          maxVal={45}
          gridLines={[10, 20, 30, 40]}
          rightHint={resp.inspTruncatedByPMax ? 'Pmax LIMIT' : `Mean ${resp.meanAirwayPressureCmH2O.toFixed(1)} cmH₂O`}
        />
        <SweepCanvas
          bufferKey="flow"
          domain="vent"
          label="Flow"
          unit="L/s"
          color="#38bdf8"
          minVal={-1.2}
          maxVal={1.2}
          zeroLine
          rightHint="Insp + / Exp −"
        />
        <SweepCanvas
          bufferKey="volume"
          domain="vent"
          label="Volume"
          unit="mL above FRC₀"
          color="#34d399"
          minVal={0}
          maxVal={1400}
          gridLines={[400, 800, 1200]}
          rightHint={`Vte ${resp.vteMl.toFixed(0)} mL`}
        />
      </div>

      {/* Measured telemetry strip */}
      <div className="grid shrink-0 grid-cols-10 divide-x divide-[#1a222d] border-t border-[#1e2835] bg-[#0d1218] text-center">
        {[
          {
            label: 'Ppeak',
            val: resp.pPeakCmH2O.toFixed(1),
            unit: 'cmH₂O',
            alert: pPeakAlarm,
          },
          {
            label: 'Pplat',
            val: resp.pPlatCmH2O.toFixed(1),
            unit: 'cmH₂O',
            alert: false,
          },
          {
            label: 'PEEP',
            val: resp.peepSetCmH2O.toFixed(0),
            unit: 'cmH₂O',
            alert: false,
          },
          {
            label: 'Auto-PEEP',
            val: resp.autoPeepCmH2O.toFixed(1),
            unit: 'cmH₂O',
            alert: autoPeepAlarm || resp.autoPeepCmH2O > 0.5,
          },
          {
            label: 'ΔP',
            val: resp.drivingPressureCmH2O.toFixed(1),
            unit: 'cmH₂O',
            alert: false,
          },
          {
            label: 'Vte',
            val: resp.vteMl.toFixed(0),
            unit: 'mL',
            alert: false,
          },
          {
            label: 'MV',
            val: resp.minuteVentilationLPerMin.toFixed(1),
            unit: 'L/min',
            alert: false,
          },
          {
            label: 'R',
            val: lung.resistanceCmH2OPerLPerSec.toFixed(0),
            unit: 'cmH₂O/L/s',
            alert: false,
          },
          {
            label: 'C',
            val: lung.complianceMlPerCmH2O.toFixed(0),
            unit: 'mL/cmH₂O',
            alert: false,
          },
          {
            label: 'τ',
            val: resp.tauSec.toFixed(2),
            unit: 's',
            alert: false,
          },
        ].map((item) => (
          <div
            key={item.label}
            className={`px-1 py-1 ${item.alert ? 'bg-amber-950/40' : ''}`}
          >
            <div className="text-[9px] text-[#7c8b9e] whitespace-nowrap">
              {item.label}
            </div>
            <div
              className={`font-mono text-[13px] font-bold leading-tight tabular ${
                item.alert ? 'text-amber-300' : 'text-[#f1f5f9]'
              }`}
            >
              {item.val}
            </div>
            <div className="text-[8px] text-[#526072] leading-none">{item.unit}</div>
          </div>
        ))}
      </div>
    </section>
  );
}
