/**
 * Simulation runtime: owns the rAF accumulator loop, 200 Hz Float32Array
 * ring buffers, drug sparkline history, derived alarm evaluator (3 s persistence
 * + hysteresis), optional muted-by-default Web Audio beep, and typed event queue.
 */

import {
  ALARM_HYSTERESIS_FRACTION,
  ALARM_PERSISTENCE_SEC,
  DEFAULT_ALARM_THRESHOLDS,
  DT_SEC,
  MAX_FRAME_DELTA_SEC,
  MAX_STEPS_PER_FRAME,
  WAVEFORM_HZ,
  WAVEFORM_SAMPLES_PER_STEP,
} from '../data/physiology';
import { createInitialState, step, toSnapshot } from '../simulation/engine/engine';
import type {
  AlarmId,
  AlarmSeverity,
  AlarmStatus,
  AlarmThresholds,
  LogEntry,
  PatientProfile,
  SimEvent,
  SimEventPayload,
  SimSnapshot,
  SimState,
} from '../simulation/types';
import { evaluateWaveformSample } from '../simulation/waveforms/waveforms';

export const MONITOR_WINDOW_SEC = 8;
export const MONITOR_BUF_LEN = MONITOR_WINDOW_SEC * WAVEFORM_HZ; // 1600

export const VENT_WINDOW_SEC = 12;
export const VENT_BUF_LEN = VENT_WINDOW_SEC * WAVEFORM_HZ; // 2400

export const SPARK_LEN = 300; // 5 minutes at 1 Hz (or 10 min at 0.5 Hz)

export interface RingBuffers {
  ecg: Float32Array;
  art: Float32Array;
  pleth: Float32Array;
  capno: Float32Array;
  monitorHead: number;
  monitorFilled: number;

  paw: Float32Array;
  flow: Float32Array;
  volume: Float32Array;
  ventHead: number;
  ventFilled: number;

  propofolCp: Float32Array;
  propofolCe: Float32Array;
  phenylCp: Float32Array;
  phenylCe: Float32Array;
  sparkHead: number;
  sparkCount: number;
}

interface AlarmRuleDef {
  id: AlarmId;
  label: string;
  severity: AlarmSeverity;
  direction: 'high' | 'low';
  getValue: (s: SimSnapshot) => number;
  getThreshold: (t: AlarmThresholds) => number;
  formatValue: (v: number) => string;
  formatThreshold: (t: number) => string;
}

const ALARM_RULES: ReadonlyArray<AlarmRuleDef> = [
  {
    id: 'HIGH_PPEAK',
    label: 'High Ppeak',
    severity: 'critical',
    direction: 'high',
    getValue: (s) => s.respiratory.pPeakCmH2O,
    getThreshold: (t) => t.highPpeakCmH2O,
    formatValue: (v) => `${v.toFixed(0)} cmH2O`,
    formatThreshold: (t) => `> ${t.toFixed(0)}`,
  },
  {
    id: 'AUTO_PEEP',
    label: 'Auto-PEEP',
    severity: 'warning',
    direction: 'high',
    getValue: (s) => s.respiratory.autoPeepCmH2O,
    getThreshold: (t) => t.autoPeepCmH2O,
    formatValue: (v) => `${v.toFixed(1)} cmH2O`,
    formatThreshold: (t) => `> ${t.toFixed(1)}`,
  },
  {
    id: 'LOW_VTE',
    label: 'Low Vte',
    severity: 'warning',
    direction: 'low',
    getValue: (s) => s.respiratory.vteMl,
    getThreshold: (t) => t.lowVteMl,
    formatValue: (v) => `${v.toFixed(0)} mL`,
    formatThreshold: (t) => `< ${t.toFixed(0)}`,
  },
  {
    id: 'LOW_MV',
    label: 'Low MV',
    severity: 'warning',
    direction: 'low',
    getValue: (s) => s.respiratory.minuteVentilationLPerMin,
    getThreshold: (t) => t.lowMvLPerMin,
    formatValue: (v) => `${v.toFixed(1)} L/m`,
    formatThreshold: (t) => `< ${t.toFixed(1)}`,
  },
  {
    id: 'LOW_SPO2',
    label: 'Low SpO2',
    severity: 'critical',
    direction: 'low',
    getValue: (s) => s.respiratory.spO2Pct,
    getThreshold: (t) => t.lowSpO2Pct,
    formatValue: (v) => `${v.toFixed(0)}%`,
    formatThreshold: (t) => `< ${t.toFixed(0)}%`,
  },
  {
    id: 'LOW_MAP',
    label: 'Low MAP',
    severity: 'critical',
    direction: 'low',
    getValue: (s) => s.cardiovascular.mapMmHg,
    getThreshold: (t) => t.lowMapMmHg,
    formatValue: (v) => `${v.toFixed(0)} mmHg`,
    formatThreshold: (t) => `< ${t.toFixed(0)}`,
  },
  {
    id: 'HIGH_MAP',
    label: 'High MAP',
    severity: 'warning',
    direction: 'high',
    getValue: (s) => s.cardiovascular.mapMmHg,
    getThreshold: (t) => t.highMapMmHg,
    formatValue: (v) => `${v.toFixed(0)} mmHg`,
    formatThreshold: (t) => `> ${t.toFixed(0)}`,
  },
  {
    id: 'BRADYCARDIA',
    label: 'Bradycardia',
    severity: 'critical',
    direction: 'low',
    getValue: (s) => s.cardiovascular.heartRateBpm,
    getThreshold: (t) => t.bradycardiaBpm,
    formatValue: (v) => `${v.toFixed(0)} bpm`,
    formatThreshold: (t) => `< ${t.toFixed(0)}`,
  },
  {
    id: 'TACHYCARDIA',
    label: 'Tachycardia',
    severity: 'warning',
    direction: 'high',
    getValue: (s) => s.cardiovascular.heartRateBpm,
    getThreshold: (t) => t.tachycardiaBpm,
    formatValue: (v) => `${v.toFixed(0)} bpm`,
    formatThreshold: (t) => `> ${t.toFixed(0)}`,
  },
];

interface AlarmRuntime {
  active: boolean;
  acknowledged: boolean;
  pendingSec: number;
}

export interface RunnerListenerPayload {
  snapshot: SimSnapshot;
  isRunning: boolean;
  speed: 1 | 2 | 5;
  alarms: AlarmStatus[];
  alarmThresholds: AlarmThresholds;
  audioEnabled: boolean;
  logEntries: LogEntry[];
}

export class SimulationRunner {
  private initialState: SimState;
  private state: SimState;
  private events: SimEvent[] = [];
  private nextEventId = 1;
  private logEntries: LogEntry[] = [];
  private nextLogId = 1;

  private isRunning = true;
  private speed: 1 | 2 | 5 = 1;
  private rafId: number | null = null;
  private lastFrameMs = 0;
  private accumulatorSec = 0;
  private lastSnapshotEmitMs = 0;
  private lastSparkSampleStep = -100;
  private lastBeepMs = 0;

  private alarmThresholds: AlarmThresholds = { ...DEFAULT_ALARM_THRESHOLDS };
  private alarmStates = new Map<AlarmId, AlarmRuntime>();
  private audioEnabled = false;
  private audioCtx: AudioContext | null = null;

  private listeners = new Set<(payload: RunnerListenerPayload) => void>();

  public readonly buffers: RingBuffers = {
    ecg: new Float32Array(MONITOR_BUF_LEN),
    art: new Float32Array(MONITOR_BUF_LEN),
    pleth: new Float32Array(MONITOR_BUF_LEN),
    capno: new Float32Array(MONITOR_BUF_LEN),
    monitorHead: 0,
    monitorFilled: 0,

    paw: new Float32Array(VENT_BUF_LEN),
    flow: new Float32Array(VENT_BUF_LEN),
    volume: new Float32Array(VENT_BUF_LEN),
    ventHead: 0,
    ventFilled: 0,

    propofolCp: new Float32Array(SPARK_LEN),
    propofolCe: new Float32Array(SPARK_LEN),
    phenylCp: new Float32Array(SPARK_LEN),
    phenylCe: new Float32Array(SPARK_LEN),
    sparkHead: 0,
    sparkCount: 0,
  };

  constructor() {
    this.initialState = createInitialState();
    this.state = this.initialState;
    this.initAlarmStates();
    this.pushLog('system', 'Session initialized — intubated passive baseline.');
    this.recordSparkSample();
  }

  private initAlarmStates(): void {
    this.alarmStates.clear();
    for (const rule of ALARM_RULES) {
      this.alarmStates.set(rule.id, {
        active: false,
        acknowledged: false,
        pendingSec: 0,
      });
    }
  }

  private clearBuffers(): void {
    this.buffers.ecg.fill(0);
    this.buffers.art.fill(0);
    this.buffers.pleth.fill(0);
    this.buffers.capno.fill(0);
    this.buffers.monitorHead = 0;
    this.buffers.monitorFilled = 0;

    this.buffers.paw.fill(0);
    this.buffers.flow.fill(0);
    this.buffers.volume.fill(0);
    this.buffers.ventHead = 0;
    this.buffers.ventFilled = 0;

    this.buffers.propofolCp.fill(0);
    this.buffers.propofolCe.fill(0);
    this.buffers.phenylCp.fill(0);
    this.buffers.phenylCe.fill(0);
    this.buffers.sparkHead = 0;
    this.buffers.sparkCount = 0;
    this.lastSparkSampleStep = -100;
  }

  private pushLog(
    kind: LogEntry['kind'],
    message: string,
    severity?: AlarmSeverity
  ): void {
    const entry: LogEntry = {
      id: this.nextLogId++,
      stepIndex: this.state.stepIndex,
      simTimeSec: this.state.simTimeSec,
      kind,
      message,
      severity,
    };
    this.logEntries = [entry, ...this.logEntries].slice(0, 200);
  }

  private recordSparkSample(): void {
    const b = this.buffers;
    const p = this.state.pharmacology.propofol;
    const ph = this.state.pharmacology.phenylephrine;
    b.propofolCp[b.sparkHead] = p.cpConc;
    b.propofolCe[b.sparkHead] = p.ceConc;
    b.phenylCp[b.sparkHead] = ph.cpConc;
    b.phenylCe[b.sparkHead] = ph.ceConc;
    b.sparkHead = (b.sparkHead + 1) % SPARK_LEN;
    b.sparkCount = Math.min(SPARK_LEN, b.sparkCount + 1);
    this.lastSparkSampleStep = this.state.stepIndex;
  }

  private pushWaveformSamples(): void {
    const b = this.buffers;
    for (let k = 0; k < WAVEFORM_SAMPLES_PER_STEP; k++) {
      const subOffset = (k / WAVEFORM_SAMPLES_PER_STEP) * DT_SEC;
      const sample = evaluateWaveformSample(this.state, subOffset);

      b.ecg[b.monitorHead] = sample.ecgMv;
      b.art[b.monitorHead] = sample.artMmHg;
      b.pleth[b.monitorHead] = sample.plethNorm;
      b.capno[b.monitorHead] = sample.capnoMmHg;
      b.monitorHead = (b.monitorHead + 1) % MONITOR_BUF_LEN;
      b.monitorFilled = Math.min(MONITOR_BUF_LEN, b.monitorFilled + 1);

      b.paw[b.ventHead] = sample.pawCmH2O;
      b.flow[b.ventHead] = sample.flowLPerSec;
      b.volume[b.ventHead] = sample.volumeMl;
      b.ventHead = (b.ventHead + 1) % VENT_BUF_LEN;
      b.ventFilled = Math.min(VENT_BUF_LEN, b.ventFilled + 1);
    }
  }

  private evaluateAlarms(snapshot: SimSnapshot, dtSec: number): boolean {
    let changed = false;
    for (const rule of ALARM_RULES) {
      const rt = this.alarmStates.get(rule.id)!;
      const val = rule.getValue(snapshot);
      const thr = rule.getThreshold(this.alarmThresholds);
      const hyst = Math.max(0.2, Math.abs(thr) * ALARM_HYSTERESIS_FRACTION);

      const violated =
        rule.direction === 'high' ? val > thr : val < thr;
      const cleared =
        rule.direction === 'high' ? val <= thr - hyst : val >= thr + hyst;

      if (!rt.active) {
        if (violated) {
          rt.pendingSec += dtSec;
          if (rt.pendingSec >= ALARM_PERSISTENCE_SEC) {
            rt.active = true;
            rt.acknowledged = false;
            rt.pendingSec = ALARM_PERSISTENCE_SEC;
            changed = true;
            this.pushLog(
              'alarm',
              `ALARM: ${rule.label} (${rule.formatValue(val)}, limit ${rule.formatThreshold(thr)})`,
              rule.severity
            );
          }
        } else {
          rt.pendingSec = 0;
        }
      } else {
        if (cleared) {
          rt.active = false;
          rt.acknowledged = false;
          rt.pendingSec = 0;
          changed = true;
          this.pushLog(
            'alarm',
            `CLEARED: ${rule.label} (${rule.formatValue(val)})`
          );
        }
      }
    }
    return changed;
  }

  private maybePlayAlarmBeep(alarms: AlarmStatus[], nowMs: number): void {
    if (!this.audioEnabled || !this.audioCtx) return;
    const activeUnack = alarms.filter((a) => a.active && !a.acknowledged);
    if (activeUnack.length === 0) return;

    const isCritical = activeUnack.some((a) => a.severity === 'critical');
    const intervalMs = isCritical ? 1100 : 2200;
    if (nowMs - this.lastBeepMs < intervalMs) return;
    this.lastBeepMs = nowMs;

    try {
      const ctx = this.audioCtx;
      if (ctx.state === 'suspended') {
        void ctx.resume();
      }
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.value = isCritical ? 880 : 620;
      gain.gain.setValueAtTime(0.001, ctx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.06, ctx.currentTime + 0.015);
      gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.16);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(ctx.currentTime);
      osc.stop(ctx.currentTime + 0.17);
    } catch {
      // Ignore audio errors if blocked by browser policy
    }
  }

  private getAlarmStatuses(snapshot: SimSnapshot): AlarmStatus[] {
    return ALARM_RULES.map((rule) => {
      const rt = this.alarmStates.get(rule.id)!;
      const val = rule.getValue(snapshot);
      const thr = rule.getThreshold(this.alarmThresholds);
      return {
        id: rule.id,
        label: rule.label,
        severity: rule.severity,
        active: rt.active,
        acknowledged: rt.acknowledged,
        valueText: rule.formatValue(val),
        thresholdText: rule.formatThreshold(thr),
        pendingSeconds: rt.pendingSec,
      };
    });
  }

  private emit(): void {
    const snapshot = toSnapshot(this.state);
    const payload: RunnerListenerPayload = {
      snapshot,
      isRunning: this.isRunning,
      speed: this.speed,
      alarms: this.getAlarmStatuses(snapshot),
      alarmThresholds: { ...this.alarmThresholds },
      audioEnabled: this.audioEnabled,
      logEntries: this.logEntries,
    };
    for (const cb of this.listeners) {
      cb(payload);
    }
  }

  private tick = (nowMs: number): void => {
    if (this.lastFrameMs === 0) {
      this.lastFrameMs = nowMs;
    }
    const rawDeltaSec = (nowMs - this.lastFrameMs) / 1000;
    this.lastFrameMs = nowMs;

    if (this.isRunning) {
      const clampedDelta = Math.min(MAX_FRAME_DELTA_SEC, Math.max(0, rawDeltaSec));
      this.accumulatorSec += clampedDelta * this.speed;

      let stepsRun = 0;
      let alarmChanged = false;
      while (this.accumulatorSec >= DT_SEC && stepsRun < MAX_STEPS_PER_FRAME) {
        const currentStep = this.state.stepIndex;
        const due = this.events.filter((e) => e.atStepIndex === currentStep);
        this.state = step(this.state, due.length > 0 ? due : undefined);
        this.pushWaveformSamples();
        if (this.state.stepIndex - this.lastSparkSampleStep >= 100) {
          this.recordSparkSample();
        }
        // Check alarms every 10 physics steps (0.1 s)
        if (this.state.stepIndex % 10 === 0) {
          if (this.evaluateAlarms(toSnapshot(this.state), 0.1)) {
            alarmChanged = true;
          }
        }
        this.accumulatorSec -= DT_SEC;
        stepsRun++;
      }

      if (stepsRun === MAX_STEPS_PER_FRAME) {
        // Drop excess backlog to prevent runaway loops
        this.accumulatorSec = Math.min(this.accumulatorSec, DT_SEC);
      }

      const alarms = this.getAlarmStatuses(toSnapshot(this.state));
      this.maybePlayAlarmBeep(alarms, nowMs);

      if (alarmChanged || nowMs - this.lastSnapshotEmitMs >= 333) {
        this.lastSnapshotEmitMs = nowMs;
        this.emit();
      }
    }

    this.rafId = requestAnimationFrame(this.tick);
  };

  public startLoop(): void {
    if (this.rafId !== null) return;
    this.lastFrameMs = performance.now();
    this.rafId = requestAnimationFrame(this.tick);
  }

  public stopLoop(): void {
    if (this.rafId !== null) {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
  }

  public subscribe(listener: (payload: RunnerListenerPayload) => void): () => void {
    this.listeners.add(listener);
    this.emit();
    return () => {
      this.listeners.delete(listener);
    };
  }

  public setRunning(running: boolean): void {
    this.isRunning = running;
    this.lastFrameMs = performance.now();
    this.accumulatorSec = 0;
    this.emit();
  }

  public toggleRunning(): void {
    this.setRunning(!this.isRunning);
  }

  public setSpeed(speed: 1 | 2 | 5): void {
    this.speed = speed;
    this.emit();
  }

  public dispatchEvent(payload: SimEventPayload): void {
    if (payload.type === 'PATIENT_SETUP') {
      this.applyPatientSetup(payload.patient);
      return;
    }

    const evt: SimEvent = {
      id: this.nextEventId++,
      atStepIndex: this.state.stepIndex,
      payload,
    };
    this.events.push(evt);

    // Log human-readable event line
    switch (payload.type) {
      case 'VENT_UPDATE': {
        const parts = Object.entries(payload.patch).map(([k, v]) => {
          if (k === 'mode') return `Mode ${v}`;
          if (k === 'tidalVolumeMl') return `Vt ${v} mL`;
          if (k === 'deltaPInspCmH2O') return `ΔP ${v} cmH2O`;
          if (k === 'respiratoryRateBpm') return `RR ${v}/min`;
          if (k === 'peepSetCmH2O') return `PEEP ${v} cmH2O`;
          if (k === 'ieRatio') return `I:E ${v}`;
          if (k === 'inspPausePct') return `Pause ${v}%`;
          if (k === 'fiO2Fraction') return `FiO2 ${(Number(v) * 100).toFixed(0)}%`;
          return `${k}=${String(v)}`;
        });
        this.pushLog('vent', `Vent: ${parts.join(', ')}`);
        break;
      }
      case 'LUNG_UPDATE': {
        const parts: string[] = [];
        if (payload.patch.resistanceCmH2OPerLPerSec !== undefined) {
          parts.push(`R ${payload.patch.resistanceCmH2OPerLPerSec} cmH2O/L/s`);
        }
        if (payload.patch.complianceMlPerCmH2O !== undefined) {
          parts.push(`C ${payload.patch.complianceMlPerCmH2O} mL/cmH2O`);
        }
        this.pushLog('lab', `Lab mechanics: ${parts.join(', ')}`);
        break;
      }
      case 'DRUG_BOLUS': {
        const name = payload.drugId === 'propofol' ? 'Propofol' : 'Phenylephrine';
        this.pushLog('drug', `${name} bolus: ${payload.inputLabel}`);
        break;
      }
      case 'DRUG_INFUSION_SET': {
        const name = payload.drugId === 'propofol' ? 'Propofol' : 'Phenylephrine';
        const unit = payload.drugId === 'propofol' ? 'mcg/kg/min' : 'mcg/min';
        this.pushLog(
          'drug',
          payload.active
            ? `${name} infusion ON: ${payload.rate} ${unit}`
            : `${name} infusion STOPPED`
        );
        break;
      }
    }

    // If paused, step immediately by 0? Wait: apply via next step when playing,
    // OR if paused record the event and apply immediately without advancing clock only
    // by keeping event scheduled at current stepIndex. We force a refresh so UI shows event log.
    // To show immediate feedback on drug bolus/vent updates while paused, emit log;
    // actual state mutates deterministically at start of `stepIndex` when running.
    this.emit();
  }

  public applyPatientSetup(patient: PatientProfile): void {
    this.initialState = createInitialState({ patient });
    this.state = this.initialState;
    this.events = [];
    this.logEntries = [];
    this.accumulatorSec = 0;
    this.clearBuffers();
    this.initAlarmStates();
    this.pushLog(
      'patient',
      `New patient: ${patient.ageYears}y ${patient.sex}, ${patient.totalBodyWeightKg} kg, ${patient.heightCm} cm (reset).`
    );
    this.recordSparkSample();
    this.emit();
  }

  public reset(): void {
    this.state = this.initialState;
    this.events = [];
    this.logEntries = [];
    this.accumulatorSec = 0;
    this.clearBuffers();
    this.initAlarmStates();
    this.pushLog('system', 'Simulation reset to initial state.');
    this.recordSparkSample();
    this.emit();
  }

  public acknowledgeAllAlarms(): void {
    for (const rt of this.alarmStates.values()) {
      if (rt.active) rt.acknowledged = true;
    }
    this.emit();
  }

  public updateAlarmThresholds(patch: Partial<AlarmThresholds>): void {
    this.alarmThresholds = { ...this.alarmThresholds, ...patch };
    this.pushLog('system', 'Alarm thresholds updated.');
    this.emit();
  }

  /**
   * Creates AudioContext exclusively inside a user click gesture.
   */
  public toggleAudio(): void {
    if (!this.audioEnabled) {
      if (!this.audioCtx && typeof window !== 'undefined') {
        const AudioCtx =
          window.AudioContext ||
          (window as unknown as { webkitAudioContext: typeof AudioContext })
            .webkitAudioContext;
        if (AudioCtx) {
          this.audioCtx = new AudioCtx();
        }
      }
      if (this.audioCtx && this.audioCtx.state === 'suspended') {
        void this.audioCtx.resume();
      }
      this.audioEnabled = true;
    } else {
      this.audioEnabled = false;
    }
    this.emit();
  }

  public getExportData() {
    return {
      initialState: this.initialState,
      events: [...this.events],
      logEntries: [...this.logEntries],
      snapshot: toSnapshot(this.state),
    };
  }
}

// Singleton runtime instance bound to the browser session
export const simRunner = new SimulationRunner();
