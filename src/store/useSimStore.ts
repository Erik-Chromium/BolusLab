/**
 * Zustand bridge between the decoupled SimulationRunner and React UI.
 * Receives throttled (~3 Hz) immutable snapshots; never mutates simulation state.
 */

import { create } from 'zustand';
import { DEFAULT_ALARM_THRESHOLDS } from '../data/physiology';
import { exportSessionJson } from '../runtime/exportSession';
import { simRunner } from '../runtime/simulationRunner';
import { createInitialState, toSnapshot } from '../simulation/engine/engine';
import type {
  AlarmStatus,
  AlarmThresholds,
  LogEntry,
  PatientProfile,
  SimEventPayload,
  SimSnapshot,
} from '../simulation/types';

interface SimStoreState {
  snapshot: SimSnapshot;
  isRunning: boolean;
  speed: 1 | 2 | 5;
  alarms: AlarmStatus[];
  alarmThresholds: AlarmThresholds;
  audioEnabled: boolean;
  logEntries: LogEntry[];

  // UI view state
  labDrawerOpen: boolean;
  patientModalOpen: boolean;
  alarmPopoverOpen: boolean;

  // Actions
  setLabDrawerOpen: (open: boolean) => void;
  setPatientModalOpen: (open: boolean) => void;
  setAlarmPopoverOpen: (open: boolean) => void;

  toggleRunning: () => void;
  setSpeed: (speed: 1 | 2 | 5) => void;
  reset: () => void;
  dispatchEvent: (payload: SimEventPayload) => void;
  applyPatientSetup: (patient: PatientProfile) => void;
  acknowledgeAlarms: () => void;
  updateAlarmThresholds: (patch: Partial<AlarmThresholds>) => void;
  toggleAudio: () => void;
  exportSession: () => void;
}

const initialSnapshot = toSnapshot(createInitialState());

export const useSimStore = create<SimStoreState>((set) => ({
  snapshot: initialSnapshot,
  isRunning: true,
  speed: 1,
  alarms: [],
  alarmThresholds: { ...DEFAULT_ALARM_THRESHOLDS },
  audioEnabled: false,
  logEntries: [],

  labDrawerOpen: false,
  patientModalOpen: false,
  alarmPopoverOpen: false,

  setLabDrawerOpen: (open) => set({ labDrawerOpen: open }),
  setPatientModalOpen: (open) => set({ patientModalOpen: open }),
  setAlarmPopoverOpen: (open) => set({ alarmPopoverOpen: open }),

  toggleRunning: () => simRunner.toggleRunning(),
  setSpeed: (speed) => simRunner.setSpeed(speed),
  reset: () => simRunner.reset(),
  dispatchEvent: (payload) => simRunner.dispatchEvent(payload),
  applyPatientSetup: (patient) => {
    simRunner.applyPatientSetup(patient);
    set({ patientModalOpen: false });
  },
  acknowledgeAlarms: () => simRunner.acknowledgeAllAlarms(),
  updateAlarmThresholds: (patch) => simRunner.updateAlarmThresholds(patch),
  toggleAudio: () => simRunner.toggleAudio(),
  exportSession: () => {
    exportSessionJson(simRunner.getExportData());
  },
}));

let bridgeUnsub: (() => void) | null = null;

export function connectSimRunner(): () => void {
  if (bridgeUnsub) return bridgeUnsub;
  bridgeUnsub = simRunner.subscribe((payload) => {
    useSimStore.setState({
      snapshot: payload.snapshot,
      isRunning: payload.isRunning,
      speed: payload.speed,
      alarms: payload.alarms,
      alarmThresholds: payload.alarmThresholds,
      audioEnabled: payload.audioEnabled,
      logEntries: payload.logEntries,
    });
  });
  simRunner.startLoop();
  return () => {
    simRunner.stopLoop();
    bridgeUnsub?.();
    bridgeUnsub = null;
  };
}
