/**
 * Top workstation control bar: title + disclaimer, patient modal trigger,
 * clock, Play/Pause, 1x/2x/5x speed, Reset, alarm banner + Mute/Settings,
 * Lab Drawer toggle, and Export Session JSON.
 */

import {
  Bell,
  BellOff,
  Download,
  Pause,
  Play,
  RotateCcw,
  SlidersHorizontal,
  User,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { useSimStore } from '../store/useSimStore';
import { AlarmSettingsPopover } from './AlarmSettingsPopover';

function formatClock(sec: number): string {
  const total = Math.max(0, Math.floor(sec));
  const m = Math.floor(total / 60);
  const s = total % 60;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

export function TopBar() {
  const snapshot = useSimStore((s) => s.snapshot);
  const isRunning = useSimStore((s) => s.isRunning);
  const speed = useSimStore((s) => s.speed);
  const alarms = useSimStore((s) => s.alarms);
  const audioEnabled = useSimStore((s) => s.audioEnabled);
  const alarmPopoverOpen = useSimStore((s) => s.alarmPopoverOpen);
  const labDrawerOpen = useSimStore((s) => s.labDrawerOpen);

  const toggleRunning = useSimStore((s) => s.toggleRunning);
  const setSpeed = useSimStore((s) => s.setSpeed);
  const reset = useSimStore((s) => s.reset);
  const acknowledgeAlarms = useSimStore((s) => s.acknowledgeAlarms);
  const toggleAudio = useSimStore((s) => s.toggleAudio);
  const setPatientModalOpen = useSimStore((s) => s.setPatientModalOpen);
  const setAlarmPopoverOpen = useSimStore((s) => s.setAlarmPopoverOpen);
  const setLabDrawerOpen = useSimStore((s) => s.setLabDrawerOpen);
  const exportSession = useSimStore((s) => s.exportSession);

  const activeAlarms = alarms.filter((a) => a.active);
  const hasCritical = activeAlarms.some((a) => a.severity === 'critical');
  const hasUnack = activeAlarms.some((a) => !a.acknowledged);
  const patient = snapshot.patient;

  return (
    <header className="relative z-20 flex h-11 shrink-0 items-center justify-between gap-2 border-b border-[#1e2835] bg-[#11161d] px-3 text-xs">
      {/* Left: Title + persistent subtle disclaimer */}
      <div className="flex items-center gap-3 min-w-0 shrink-0">
        <span className="text-[13px] font-bold tracking-[0.06em] text-[#f1f5f9] whitespace-nowrap">
          ANESTHESIA LAB
        </span>
        <span className="hidden xl:inline text-[11px] text-[#7c8b9e] whitespace-nowrap border-l border-[#232f3e] pl-3">
          Educational simulation — simplified models, not for clinical use.
        </span>
      </div>

      {/* Center: Patient, Clock, Transport */}
      <div className="flex items-center gap-2 shrink-0">
        <button
          type="button"
          onClick={() => setPatientModalOpen(true)}
          className="flex h-7 items-center gap-1.5 rounded border border-[#263241] bg-[#151c25] px-2.5 text-[11px] text-[#cbd5e1] hover:border-[#3b4d63] hover:text-white transition-colors whitespace-nowrap"
          title="Edit patient profile (resets simulation)"
        >
          <User className="h-3.5 w-3.5 text-[#8b99ab]" />
          <span className="tabular font-medium">
            {patient.ageYears}y {patient.sex === 'male' ? 'M' : 'F'} ·{' '}
            {patient.totalBodyWeightKg} kg
          </span>
        </button>

        <div className="flex h-7 items-center rounded border border-[#1e2835] bg-[#0a0e12] px-2.5 font-mono text-[12px] font-semibold tabular text-[#e2e8f0]">
          {formatClock(snapshot.simTimeSec)}
        </div>

        <button
          type="button"
          onClick={toggleRunning}
          className={`flex h-7 items-center gap-1 rounded border px-2.5 text-[11px] font-medium transition-colors whitespace-nowrap ${
            isRunning
              ? 'border-[#2b3849] bg-[#18222e] text-[#e2e8f0] hover:bg-[#1f2c3c]'
              : 'border-emerald-700/70 bg-emerald-950/60 text-emerald-300 hover:bg-emerald-900/60'
          }`}
        >
          {isRunning ? (
            <>
              <Pause className="h-3.5 w-3.5" />
              <span>Pause</span>
            </>
          ) : (
            <>
              <Play className="h-3.5 w-3.5" />
              <span>Play</span>
            </>
          )}
        </button>

        <div className="flex h-7 items-center rounded border border-[#1e2835] bg-[#0a0e12] p-0.5">
          {([1, 2, 5] as const).map((spd) => (
            <button
              key={spd}
              type="button"
              onClick={() => setSpeed(spd)}
              className={`h-full rounded-sm px-1.5 font-mono text-[11px] tabular transition-colors whitespace-nowrap ${
                speed === spd
                  ? 'bg-[#253345] text-[#f8fafc] font-semibold'
                  : 'text-[#7c8b9e] hover:text-[#cbd5e1]'
              }`}
            >
              {spd}×
            </button>
          ))}
        </div>

        <button
          type="button"
          onClick={reset}
          className="flex h-7 items-center gap-1 rounded border border-[#263241] bg-[#151c25] px-2 text-[11px] text-[#cbd5e1] hover:border-[#3b4d63] hover:text-white transition-colors whitespace-nowrap"
          title="Reset simulation to initial state and clear events"
        >
          <RotateCcw className="h-3.5 w-3.5" />
          <span className="hidden sm:inline">Reset</span>
        </button>
      </div>

      {/* Right: Alarm banner, Audio, Thresholds, Lab Drawer, Export */}
      <div className="flex items-center gap-1.5 shrink-0">
        {activeAlarms.length > 0 ? (
          <div
            className={`flex h-7 items-center gap-2 rounded border px-2 text-[11px] font-medium whitespace-nowrap ${
              hasCritical
                ? hasUnack
                  ? 'border-red-500/80 bg-red-950/90 text-red-200'
                  : 'border-red-800/70 bg-red-950/40 text-red-300'
                : hasUnack
                ? 'border-amber-500/80 bg-amber-950/90 text-amber-200'
                : 'border-amber-800/70 bg-amber-950/40 text-amber-300'
            }`}
          >
            <Bell className="h-3.5 w-3.5 shrink-0" />
            <span className="max-w-[165px] truncate">
              {activeAlarms[0].label}
              {activeAlarms.length > 1 ? ` +${activeAlarms.length - 1}` : ''}
            </span>
            {hasUnack && (
              <button
                type="button"
                onClick={acknowledgeAlarms}
                className="rounded bg-black/30 px-1.5 py-0.5 text-[10px] hover:bg-black/50 transition-colors"
              >
                Ack
              </button>
            )}
          </div>
        ) : (
          <div className="hidden lg:flex h-7 items-center gap-1.5 rounded border border-[#1a222d] bg-[#0c1117] px-2 text-[11px] text-[#64748b] whitespace-nowrap">
            <BellOff className="h-3 w-3" />
            <span>No alarms</span>
          </div>
        )}

        <button
          type="button"
          onClick={toggleAudio}
          className={`flex h-7 w-7 items-center justify-center rounded border transition-colors ${
            audioEnabled
              ? 'border-amber-600/70 bg-amber-950/40 text-amber-300'
              : 'border-[#263241] bg-[#151c25] text-[#7c8b9e] hover:text-[#cbd5e1]'
          }`}
          title={audioEnabled ? 'Mute alarm beep' : 'Enable alarm beep (muted by default)'}
        >
          {audioEnabled ? (
            <Volume2 className="h-3.5 w-3.5" />
          ) : (
            <VolumeX className="h-3.5 w-3.5" />
          )}
        </button>

        <div className="relative">
          <button
            type="button"
            onClick={() => setAlarmPopoverOpen(!alarmPopoverOpen)}
            className={`flex h-7 items-center gap-1 rounded border px-2 text-[11px] transition-colors whitespace-nowrap ${
              alarmPopoverOpen
                ? 'border-cyan-500/70 bg-cyan-950/40 text-cyan-200'
                : 'border-[#263241] bg-[#151c25] text-[#cbd5e1] hover:border-[#3b4d63]'
            }`}
            title="Alarm thresholds"
          >
            <Bell className="h-3.5 w-3.5" />
            <span className="hidden md:inline">Limits</span>
          </button>
          {alarmPopoverOpen && <AlarmSettingsPopover />}
        </div>

        <button
          type="button"
          onClick={() => setLabDrawerOpen(!labDrawerOpen)}
          className={`flex h-7 items-center gap-1.5 rounded border px-2.5 text-[11px] font-medium transition-colors whitespace-nowrap ${
            labDrawerOpen
              ? 'border-cyan-500/70 bg-cyan-950/50 text-cyan-200'
              : 'border-[#263241] bg-[#151c25] text-[#cbd5e1] hover:border-[#3b4d63] hover:text-white'
          }`}
        >
          <SlidersHorizontal className="h-3.5 w-3.5" />
          <span>Lab</span>
        </button>

        <button
          type="button"
          onClick={exportSession}
          className="flex h-7 items-center gap-1 rounded border border-[#263241] bg-[#151c25] px-2 text-[11px] text-[#cbd5e1] hover:border-[#3b4d63] hover:text-white transition-colors whitespace-nowrap"
          title="Export session JSON (offline download)"
        >
          <Download className="h-3.5 w-3.5" />
          <span className="hidden md:inline">Export</span>
        </button>
      </div>
    </header>
  );
}
