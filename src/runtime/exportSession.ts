/**
 * Offline JSON session export using Blob download. No network calls.
 */

import type { LogEntry, SimEvent, SimSnapshot, SimState } from '../simulation/types';

export interface SessionExportPayload {
  schemaVersion: 1;
  exportedAtIso: string;
  initialState: SimState;
  events: SimEvent[];
  logEntries: LogEntry[];
  snapshot: SimSnapshot;
}

export function exportSessionJson(payload: Omit<SessionExportPayload, 'schemaVersion' | 'exportedAtIso'>): void {
  const full: SessionExportPayload = {
    schemaVersion: 1,
    exportedAtIso: new Date().toISOString(),
    ...payload,
  };
  const json = JSON.stringify(full, null, 2);
  const blob = new Blob([json], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  const stamp = full.snapshot.simTimeSec.toFixed(0).padStart(4, '0');
  link.href = url;
  link.download = `anesthesia-lab-session-t${stamp}s.json`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}
