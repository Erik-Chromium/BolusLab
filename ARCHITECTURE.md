# ARCHITECTURE.md — Anesthesia Lab (Phase 1)

## Design principles
1. **Pure, deterministic simulation core (`/src/simulation/`)**: zero React, DOM, browser APIs, `Date`, `performance.now`, `requestAnimationFrame`, or `Math.random`.
2. **Integer fixed-step clock**: `DT_SEC = 0.01` s; `simTimeSec = stepIndex * DT_SEC`. Playback speed (`1×`, `2×`, `5×`) changes only how many steps execute per animation frame.
3. **Event-sourced inputs**: `SimEvent` carries only user/lab inputs (`VENT_UPDATE`, `LUNG_UPDATE`, `DRUG_BOLUS`, `DRUG_INFUSION_SET`, `PATIENT_SETUP`) stamped with `atStepIndex`. Alarms and log entries are derived, never replay inputs.
4. **Decoupled 200 Hz rendering**: `simulationRunner.ts` writes 2 waveform samples per physics step into preallocated `Float32Array` ring buffers. HTML5 `<canvas>` monitors read ring buffers directly inside `requestAnimationFrame` with `devicePixelRatio` scaling, sweep bar + erase gap, and `ResizeObserver`. React receives numeric vitals via Zustand at `~3 Hz`.
5. **100% offline / zero network**: no backend, database, auth, CDN scripts, external fonts, API keys, or runtime `fetch()`.

## Directory layout
```text
/src
  /simulation
    types.ts                     # Unit-suffixed state, event, snapshot, and drug types
    utils.ts                     # Clamps, perMinToPerSec, expApproach, Severinghaus
    /engine/engine.ts            # createInitialState, step, replayEvents, toSnapshot
    /respiratory/respiratory.ts  # RC lung mechanics (exact exp PCV/exp), VCV, gas exchange
    /cardiovascular/cardiovascular.ts # Preload/contractility/SVR/HR + 1-step delayed baroreflex
    /pharmacology/pharmacology.ts     # 3-compartment RK4 PK + effect-site + channel composition
    /waveforms/waveforms.ts      # Pure 200 Hz ECG, Art, Pleth, Capnogram evaluators
    /verification/goldenPhysics.ts    # 8 headless invariant checks (framework-free)
  /data
    physiology.ts                # Defaults, limits, alarm thresholds, constants
    drugs.ts                     # DrugDefinition registry (Propofol, Phenylephrine)
    paramMeta.ts                 # Runtime-readable audit table for Lab Drawer
  /runtime
    simulationRunner.ts          # rAF accumulator loop, ring buffers, alarm evaluator, Web Audio beep
    exportSession.ts             # Offline Blob JSON session download
  /store
    useSimStore.ts               # Zustand bridge (~3 Hz snapshots + typed event dispatch)
  /components
    TopBar.tsx                   # Disclaimer, patient modal trigger, clock, transport, alarm banner, drawer, export
    PatientMonitor.tsx           # 4 stacked sweep canvases + high-contrast numeric vitals column
    AnesthesiaMachine.tsx        # VCV/PCV controls, 3 vent canvases, measured strip
    MedicationTray.tsx           # Propofol & Phenylephrine panels + Cp/Ce sparklines + Event Log
    LabDrawer.tsx                # R/C overrides, Physics Self-Check, Model Assumptions & Constants
    PatientModal.tsx             # Patient setup modal (resets simulation on apply)
    AlarmSettingsPopover.tsx     # Threshold editor popover
    SweepCanvas.tsx              # Reusable DPR-scaled ring-buffer sweep canvas
/tests
  goldenPhysics.test.ts          # Vitest wrapper (excluded from Vite/tsc build)
```

## Extension seams (ready for Phase 2 without stubbed UI)
- **Drug registry (`DRUG_REGISTRY`)**: add one drug definition entry in `/src/data/drugs.ts` (`pk` + `effects[]`) with zero solver loop changes.
- **Event union (`SimEventPayload`)**: typed input union ready for inhaled agents, opioids, neuromuscular blockers, or scenarios.
- **Effect channels (`EffectChannel`)**: `svr | preload | contractility | baroreflexGain | hypnoticDepth`.

## Exported session schema
`Export Session JSON` downloads:
```json
{
  "schemaVersion": 1,
  "initialState": { "...": "SimState" },
  "events": [ { "id": 1, "atStepIndex": 0, "payload": {} } ],
  "logEntries": [ { "id": 1, "stepIndex": 0, "simTimeSec": 0, "kind": "system", "message": "..." } ],
  "snapshot": { "...": "SimSnapshot" }
}
```
