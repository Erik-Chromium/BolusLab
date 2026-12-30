/**
 * ANESTHESIA LAB — Phase 1 desktop-first dark OR workstation.
 * Connects the decoupled SimulationRunner to the Zustand snapshot bridge.
 */

import { useEffect } from 'react';
import { AnesthesiaMachine } from './components/AnesthesiaMachine';
import { LabDrawer } from './components/LabDrawer';
import { MedicationTray } from './components/MedicationTray';
import { PatientModal } from './components/PatientModal';
import { PatientMonitor } from './components/PatientMonitor';
import { TopBar } from './components/TopBar';
import { connectSimRunner } from './store/useSimStore';

export default function App() {
  useEffect(() => {
    const disconnect = connectSimRunner();
    return disconnect;
  }, []);

  return (
    <div className="flex h-screen w-screen flex-col overflow-hidden bg-[#0a0e12] text-[#e2e8f0]">
      <TopBar />

      <main className="flex flex-1 min-h-0 gap-2 p-2">
        {/* Left/Center: Patient Monitor + Anesthesia Machine */}
        <div className="flex flex-1 min-w-0 min-h-0 flex-col gap-2">
          <PatientMonitor />
          <AnesthesiaMachine />
        </div>

        {/* Right: Medication Tray + Event Log */}
        <MedicationTray />
      </main>

      <LabDrawer />
      <PatientModal />
    </div>
  );
}
