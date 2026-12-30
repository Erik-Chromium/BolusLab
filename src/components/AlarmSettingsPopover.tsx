/**
 * Compact alarm threshold editor popover anchored in the TopBar.
 */

import { DEFAULT_ALARM_THRESHOLDS } from '../data/physiology';
import type { AlarmThresholds } from '../simulation/types';
import { useSimStore } from '../store/useSimStore';

const FIELDS: ReadonlyArray<{
  key: keyof AlarmThresholds;
  label: string;
  unit: string;
  step: number;
}> = [
  { key: 'highPpeakCmH2O', label: 'High Ppeak', unit: 'cmH₂O', step: 1 },
  { key: 'autoPeepCmH2O', label: 'Auto-PEEP', unit: 'cmH₂O', step: 0.5 },
  { key: 'lowVteMl', label: 'Low Vte', unit: 'mL', step: 20 },
  { key: 'lowMvLPerMin', label: 'Low MV', unit: 'L/min', step: 0.5 },
  { key: 'lowSpO2Pct', label: 'Low SpO₂', unit: '%', step: 1 },
  { key: 'lowMapMmHg', label: 'Low MAP', unit: 'mmHg', step: 5 },
  { key: 'highMapMmHg', label: 'High MAP', unit: 'mmHg', step: 5 },
  { key: 'bradycardiaBpm', label: 'Bradycardia', unit: 'bpm', step: 5 },
  { key: 'tachycardiaBpm', label: 'Tachycardia', unit: 'bpm', step: 5 },
];

export function AlarmSettingsPopover() {
  const thresholds = useSimStore((s) => s.alarmThresholds);
  const update = useSimStore((s) => s.updateAlarmThresholds);
  const close = useSimStore((s) => s.setAlarmPopoverOpen);

  return (
    <div className="absolute right-0 top-9 z-50 w-64 rounded border border-[#253140] bg-[#11161d] p-3 text-xs shadow-2xl">
      <div className="mb-2 flex items-center justify-between border-b border-[#1e2835] pb-1.5">
        <span className="font-semibold text-[#e2e8f0]">Alarm Limits</span>
        <button
          type="button"
          onClick={() => update({ ...DEFAULT_ALARM_THRESHOLDS })}
          className="text-[10px] text-cyan-400 hover:text-cyan-300"
        >
          Defaults
        </button>
      </div>
      <div className="space-y-1.5">
        {FIELDS.map((f) => (
          <div key={f.key} className="flex items-center justify-between gap-2">
            <span className="text-[11px] text-[#94a3b8]">{f.label}</span>
            <div className="flex items-center gap-1">
              <input
                type="number"
                step={f.step}
                value={thresholds[f.key]}
                onChange={(e) => {
                  const val = Number(e.target.value);
                  if (Number.isFinite(val)) {
                    update({ [f.key]: val });
                  }
                }}
                className="h-6 w-16 rounded border border-[#253140] bg-[#080b0f] px-1.5 text-right font-mono text-[11px] tabular text-[#f1f5f9] focus:border-cyan-500 focus:outline-none"
              />
              <span className="w-10 text-[9px] text-[#64748b]">{f.unit}</span>
            </div>
          </div>
        ))}
      </div>
      <div className="mt-2.5 flex justify-end border-t border-[#1e2835] pt-2">
        <button
          type="button"
          onClick={() => close(false)}
          className="h-6 rounded border border-[#263241] bg-[#151c25] px-2.5 text-[10px] text-[#cbd5e1] hover:text-white"
        >
          Close
        </button>
      </div>
    </div>
  );
}
