import React from 'react';
import { Download, FileText } from 'lucide-react';
import {
  formatPressureFromBar,
  formatPressureFromPsi,
  formatTemp,
} from '../simulation/engineeringMath';
import {
  ComputedEngineSpecs,
  EngineConfig,
  EngineFaultId,
  LiveTelemetryFrame,
  UnitSystem,
} from '../types/engine';
import { PvCycleDiagram } from './PvCycleDiagram';

interface TelemetryScopeProps {
  config: EngineConfig;
  specs: ComputedEngineSpecs;
  history: LiveTelemetryFrame[];
  latest: LiveTelemetryFrame;
  activeFaults: EngineFaultId[];
  unitSystem: UnitSystem;
  onExportCsv: () => void;
  onExportLabReport: () => void;
}

export const TelemetryScope: React.FC<TelemetryScopeProps> = ({
  config,
  specs,
  history,
  latest,
  activeFaults,
  unitSystem,
  onExportCsv,
  onExportLabReport,
}) => {
  const W = 420;
  const H = 148;

  const makeLine = (extractor: (f: LiveTelemetryFrame) => number, min: number, max: number) => {
    if (history.length < 2) return '';
    return history
      .map((f, idx) => {
        const x = (idx / Math.max(1, history.length - 1)) * W;
        const norm = Math.max(0, Math.min(1, (extractor(f) - min) / Math.max(0.001, max - min)));
        const y = H - 8 - norm * (H - 16);
        return `${idx === 0 ? 'M' : 'L'} ${x.toFixed(1)} ${y.toFixed(1)}`;
      })
      .join(' ');
  };

  const rpmPath = makeLine((f) => f.rpm, 600, 10500);
  const boostPath = makeLine((f) => f.boostPsi, 0, 36);
  const egtPath = makeLine((f) => f.egtC, 250, 1050);

  const cylP = formatPressureFromBar(latest.cylinderPressureBar, unitSystem);
  const oilP = formatPressureFromBar(latest.oilPressureBar, unitSystem);
  const egtT = formatTemp(latest.egtC, unitSystem);
  const oilT = formatTemp(latest.oilTempC, unitSystem);
  const coolT = formatTemp(latest.coolantTempC, unitSystem);
  const boostFmt = formatPressureFromPsi(latest.boostPsi, unitSystem);

  return (
    <div className="flex flex-col gap-3.5">
      {/* Section 1: Live Thermodynamic P-V Indicator Diagram / P-theta Trace */}
      <div>
        <PvCycleDiagram
          config={config}
          telemetry={latest}
          activeFaults={activeFaults}
          unitSystem={unitSystem}
        />
      </div>

      {/* Section 2: Multi-Channel Real-Time Oscilloscope */}
      <div className="flex flex-col justify-between">
        <div className="flex items-center justify-between text-xs text-slate-600 dark:text-slate-400 mb-1.5">
          <div className="flex items-center gap-3">
            <span className="flex items-center gap-1.5 text-amber-600 dark:text-amber-400 font-medium">
              <span className="inline-block w-2.5 h-0.5 bg-amber-600 dark:bg-amber-400" />
              RPM
            </span>
            <span className="flex items-center gap-1.5 text-cyan-700 dark:text-cyan-400 font-medium">
              <span className="inline-block w-2.5 h-0.5 bg-cyan-600 dark:bg-cyan-400" />
              MAP
            </span>
            <span className="flex items-center gap-1.5 text-rose-600 dark:text-rose-400 font-medium">
              <span className="inline-block w-2.5 h-0.5 bg-rose-600 dark:bg-rose-400" />
              EGT
            </span>
          </div>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={onExportCsv}
              className="flex items-center gap-1 px-2 py-0.5 text-[11px] font-medium text-slate-700 dark:text-slate-200 bg-slate-100 hover:bg-slate-200 dark:bg-[#1c212c] dark:hover:bg-[#262d3c] border border-slate-300 dark:border-white/10 rounded transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Download className="w-3 h-3" />
              CSV
            </button>
            <button
              type="button"
              onClick={onExportLabReport}
              className="flex items-center gap-1 px-2 py-0.5 text-[11px] font-medium text-blue-700 dark:text-amber-300 bg-blue-50 hover:bg-blue-100 dark:bg-amber-500/15 dark:hover:bg-amber-500/25 border border-blue-200 dark:border-amber-500/35 rounded transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <FileText className="w-3 h-3" />
              Lab Report
            </button>
          </div>
        </div>
        <svg
          viewBox={`0 0 ${W} ${H}`}
          className="w-full h-[148px] bg-slate-50 dark:bg-[#0c0f15] border border-slate-200 dark:border-white/10 rounded block"
        >
          {[0.25, 0.5, 0.75].map((f) => (
            <line
              key={f}
              x1={0}
              y1={H * f}
              x2={W}
              y2={H * f}
              className="stroke-slate-200 dark:stroke-white/6"
              strokeWidth="1"
            />
          ))}
          {egtPath && <path d={egtPath} fill="none" stroke="#e11d48" strokeWidth="1.4" opacity="0.85" />}
          {boostPath && <path d={boostPath} fill="none" stroke="#0891b2" strokeWidth="1.6" />}
          {rpmPath && <path d={rpmPath} fill="none" stroke="#d97706" strokeWidth="1.8" />}
        </svg>
        <div className="flex items-center justify-between text-[11px] font-mono-num text-slate-500 dark:text-slate-400 mt-1">
          <span>
            Boost {boostFmt.value} {boostFmt.unit} · AFR {latest.afr.toFixed(1)}:1
          </span>
          <span>
            MAF <strong className="text-slate-900 dark:text-slate-100">{latest.airMassFlowGs.toFixed(1)} g/s</strong>
          </span>
        </div>
      </div>

      {/* Section 3: Structured Engineering Telemetry Matrix */}
      <div className="grid grid-cols-3 gap-x-3 gap-y-2.5 bg-slate-50 dark:bg-[#0c0f15] border border-slate-200 dark:border-white/10 rounded p-3 text-xs">
        <div>
          <div className="text-slate-500 text-[10px]">BSFC</div>
          <div className="font-mono-num text-sm font-semibold text-slate-900 dark:text-slate-100 mt-0.5">
            {latest.bsfcGKwh > 0 ? latest.bsfcGKwh : '—'}{' '}
            <span className="text-slate-500 text-[10px] font-normal">g/kWh</span>
          </div>
        </div>
        <div>
          <div className="text-slate-500 text-[10px]">Vol. Eff.</div>
          <div className="font-mono-num text-sm font-semibold text-slate-900 dark:text-slate-100 mt-0.5">
            {latest.volumetricEfficiency.toFixed(1)}
            <span className="text-slate-500 text-[10px] font-normal">%</span>
          </div>
        </div>
        <div>
          <div className="text-slate-500 text-[10px]">Otto / Brake η</div>
          <div className="font-mono-num text-sm font-semibold text-blue-600 dark:text-cyan-400 mt-0.5">
            {specs.idealOttoEffPct.toFixed(0)}/{specs.thermalEfficiencyPct.toFixed(0)}%
          </div>
        </div>
        <div>
          <div className="text-slate-500 text-[10px]">Peak Cyl P</div>
          <div className="font-mono-num text-sm text-slate-900 dark:text-slate-100 mt-0.5">
            {cylP.value} <span className="text-slate-500 text-[10px]">{cylP.unit}</span>
          </div>
        </div>
        <div>
          <div className="text-slate-500 text-[10px]">Exhaust EGT</div>
          <div className={`font-mono-num text-sm mt-0.5 ${latest.egtC > 860 ? 'text-rose-600 dark:text-rose-400 font-semibold' : 'text-slate-900 dark:text-slate-100'}`}>
            {egtT.value} <span className="text-slate-500 text-[10px]">{egtT.unit}</span>
          </div>
        </div>
        <div>
          <div className="text-slate-500 text-[10px]">Oil / Cool</div>
          <div className="font-mono-num text-sm text-slate-900 dark:text-slate-100 mt-0.5">
            {oilT.value}/{coolT.value}
            <span className="text-slate-500 text-[10px]">{oilT.unit}</span>
          </div>
        </div>
        <div>
          <div className="text-slate-500 text-[10px]">Oil Gallery</div>
          <div className={`font-mono-num text-sm mt-0.5 ${latest.oilPressureBar < 1.0 && latest.engineRunning ? 'text-rose-600 dark:text-rose-400 font-semibold' : 'text-slate-900 dark:text-slate-100'}`}>
            {oilP.value} <span className="text-slate-500 text-[10px]">{oilP.unit}</span>
          </div>
        </div>
        <div>
          <div className="text-slate-500 text-[10px]">Bus / Spark</div>
          <div className={`font-mono-num text-sm mt-0.5 ${latest.batteryVolts < 12.6 && latest.engineRunning ? 'text-rose-600 dark:text-rose-400 font-semibold' : 'text-slate-900 dark:text-slate-100'}`}>
            {latest.batteryVolts.toFixed(1)}V · {latest.ignitionCoilKv.toFixed(0)}kV
          </div>
        </div>
        <div>
          <div className="text-slate-500 text-[10px]">Diagnostic</div>
          <div className={`font-mono-num text-sm mt-0.5 ${latest.knockDetected || latest.activeDtcs.length > 0 ? 'text-rose-600 dark:text-rose-400 font-semibold' : 'text-emerald-700 dark:text-emerald-400'}`}>
            {!latest.engineRunning
              ? 'Stopped'
              : latest.knockDetected
                ? 'Knock'
                : latest.activeDtcs.length > 0
                  ? `${latest.activeDtcs.length} DTC`
                  : 'Nominal'}
          </div>
        </div>
      </div>
    </div>
  );
};
