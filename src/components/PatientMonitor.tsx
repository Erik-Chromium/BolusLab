/**
 * Patient Monitor: 4 stacked 200 Hz sweep canvases (ECG, Art, Pleth, Capnogram)
 * paired with a high-contrast tabular numeric column on the right.
 */

import { useSimStore } from '../store/useSimStore';
import { SweepCanvas } from './SweepCanvas';

export function PatientMonitor() {
  const snapshot = useSimStore((s) => s.snapshot);
  const alarms = useSimStore((s) => s.alarms);
  const cv = snapshot.cardiovascular;
  const resp = snapshot.respiratory;

  const isActive = (id: string) => alarms.some((a) => a.id === id && a.active);
  const hrAlarm = isActive('BRADYCARDIA') || isActive('TACHYCARDIA');
  const mapAlarm = isActive('LOW_MAP') || isActive('HIGH_MAP');
  const spo2Alarm = isActive('LOW_SPO2');

  return (
    <section
      aria-label="Patient Monitor"
      className="flex flex-[54] min-h-0 overflow-hidden rounded border border-[#1e2835] bg-[#080b0f]"
    >
      {/* 4 stacked sweep canvases */}
      <div className="flex flex-1 min-w-0 flex-col border-r border-[#1e2835]">
        <SweepCanvas
          bufferKey="ecg"
          domain="monitor"
          label="ECG II"
          unit="mV"
          color="#22c55e"
          minVal={-0.6}
          maxVal={1.4}
          gridLines={[0]}
          rightHint="25 mm/s · 8 s"
        />
        <SweepCanvas
          bufferKey="art"
          domain="monitor"
          label="ART"
          unit="mmHg"
          color="#ef4444"
          minVal={30}
          maxVal={170}
          gridLines={[60, 90, 120, 150]}
          rightHint={`SVR ${cv.svrDynSecPerCm5.toFixed(0)} dyn·s/cm⁵`}
        />
        <SweepCanvas
          bufferKey="pleth"
          domain="monitor"
          label="PLETH"
          unit="norm"
          color="#06b6d4"
          minVal={0}
          maxVal={1.3}
          rightHint={`PP ${cv.pulsePressureMmHg.toFixed(0)} mmHg`}
        />
        <SweepCanvas
          bufferKey="capno"
          domain="monitor"
          label="CO₂"
          unit="mmHg"
          color="#facc15"
          minVal={0}
          maxVal={60}
          gridLines={[20, 40]}
          rightHint={`PaCO₂ ${resp.paCO2MmHg.toFixed(0)} mmHg`}
        />
      </div>

      {/* Numeric vitals column */}
      <div className="flex w-[212px] shrink-0 flex-col bg-[#0d1218]">
        {/* HR */}
        <div
          className={`flex flex-1 flex-col justify-between border-b border-[#1a222d] px-3 py-1.5 ${
            hrAlarm ? 'bg-red-950/35' : ''
          }`}
        >
          <div className="flex items-center justify-between text-[10px] tracking-wider text-[#8b99ab]">
            <span className="font-semibold text-[#22c55e]">HR</span>
            <span>bpm</span>
          </div>
          <div className="font-mono text-[38px] font-bold leading-none tabular text-[#22c55e]">
            {cv.heartRateBpm.toFixed(0)}
          </div>
          <div className="text-[10px] font-mono tabular text-[#64748b]">
            CO {cv.cardiacOutputLPerMin.toFixed(1)} L/m · SV {cv.strokeVolumeMl.toFixed(0)} mL
          </div>
        </div>

        {/* ART SBP/DBP (MAP) */}
        <div
          className={`flex flex-1 flex-col justify-between border-b border-[#1a222d] px-3 py-1.5 ${
            mapAlarm ? 'bg-red-950/35' : ''
          }`}
        >
          <div className="flex items-center justify-between text-[10px] tracking-wider text-[#8b99ab]">
            <span className="font-semibold text-[#ef4444]">ART</span>
            <span>mmHg</span>
          </div>
          <div className="flex items-baseline gap-1.5">
            <span className="font-mono text-[28px] font-bold leading-none tabular text-[#ef4444]">
              {cv.sbpMmHg.toFixed(0)}/{cv.dbpMmHg.toFixed(0)}
            </span>
          </div>
          <div className="flex items-baseline justify-between font-mono text-[11px] tabular text-[#fca5a5]">
            <span>MAP {cv.mapMmHg.toFixed(0)}</span>
            <span className="text-[10px] text-[#64748b]">
              PL {(cv.preloadFactor * 100).toFixed(0)}%
            </span>
          </div>
        </div>

        {/* SpO2 */}
        <div
          className={`flex flex-1 flex-col justify-between border-b border-[#1a222d] px-3 py-1.5 ${
            spo2Alarm ? 'bg-red-950/35' : ''
          }`}
        >
          <div className="flex items-center justify-between text-[10px] tracking-wider text-[#8b99ab]">
            <span className="font-semibold text-[#06b6d4]">SpO₂</span>
            <span>%</span>
          </div>
          <div className="font-mono text-[36px] font-bold leading-none tabular text-[#06b6d4]">
            {resp.spO2Pct.toFixed(0)}
          </div>
          <div className="text-[10px] font-mono tabular text-[#64748b]">
            PaO₂ {resp.paO2MmHg.toFixed(0)} mmHg · FiO₂ {(snapshot.vent.fiO2Fraction * 100).toFixed(0)}%
          </div>
        </div>

        {/* EtCO2 / RR & Depth idx (sim) */}
        <div className="flex flex-1 flex-col justify-between px-3 py-1.5">
          <div className="flex items-center justify-between text-[10px] tracking-wider text-[#8b99ab]">
            <span className="font-semibold text-[#facc15]">EtCO₂</span>
            <span>RR {snapshot.vent.respiratoryRateBpm}/m</span>
          </div>
          <div className="flex items-baseline justify-between">
            <span className="font-mono text-[32px] font-bold leading-none tabular text-[#facc15]">
              {resp.etCO2MmHg.toFixed(0)}
            </span>
            <div className="text-right">
              <div className="text-[9px] text-[#a78bfa] tracking-wide">
                Depth idx (sim)
              </div>
              <div className="font-mono text-[20px] font-bold leading-none tabular text-[#c4b5fd]">
                {snapshot.hypnoticDepthIndex0to100.toFixed(0)}
              </div>
            </div>
          </div>
          <div className="flex justify-between text-[10px] font-mono tabular text-[#64748b]">
            <span>mmHg</span>
            <span>Baro blunt {(cv.baroreflexBluntingFraction * 100).toFixed(0)}%</span>
          </div>
        </div>
      </div>
    </section>
  );
}
