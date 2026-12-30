import React, { useState } from 'react';
import {
  Activity,
  AlertTriangle,
  BookOpen,
  CheckCircle2,
  EyeOff,
  Power,
  RotateCcw,
  Shuffle,
  Wrench,
  Zap,
} from 'lucide-react';
import {
  ASE_LAB_CASES,
  formatPressureFromBar,
  formatPressureFromPsi,
  formatTemp,
} from '../simulation/engineeringMath';
import {
  ENGINE_FAULTS_CATALOG,
  ENGINE_PARTS_CATALOG,
  getPartMetadata,
} from '../simulation/oemEngines';
import {
  DiagnosticLabCase,
  EngineFaultId,
  EnginePartId,
  LiveTelemetryFrame,
  UnitSystem,
} from '../types/engine';

interface DiagnosticsPanelProps {
  removedParts: EnginePartId[];
  activeFaults: EngineFaultId[];
  selectedPart: EnginePartId | null;
  telemetry: LiveTelemetryFrame;
  crankTestActive: boolean;
  unitSystem: UnitSystem;
  activeLabCaseId: string | null;
  blindExamMode: boolean;
  examSolved: boolean;
  onSelectPart: (partId: EnginePartId) => void;
  onTogglePartRemoved: (partId: EnginePartId) => void;
  onStripTopEnd: () => void;
  onReassembleAll: () => void;
  onToggleFault: (faultId: EngineFaultId) => void;
  onRepairPart: (partId: EnginePartId) => void;
  onInjectRandomFault: () => void;
  onStartBlindExam: () => void;
  onStartLabCase: (labCase: DiagnosticLabCase) => void;
  onClearAllFaults: () => void;
  onCrankTestChange: (active: boolean) => void;
}

export const DiagnosticsPanel: React.FC<DiagnosticsPanelProps> = ({
  removedParts,
  activeFaults,
  selectedPart,
  telemetry,
  crankTestActive,
  unitSystem,
  activeLabCaseId,
  blindExamMode,
  examSolved,
  onSelectPart,
  onTogglePartRemoved,
  onStripTopEnd,
  onReassembleAll,
  onToggleFault,
  onRepairPart,
  onInjectRandomFault,
  onStartBlindExam,
  onStartLabCase,
  onClearAllFaults,
  onCrankTestChange,
}) => {
  const [faultTab, setFaultTab] = useState<'Labs' | 'Electrical' | 'Mechanical' | 'OBD'>('Labs');

  const activePartId: EnginePartId = selectedPart ?? 'ignitionCoils';
  const partMeta = getPartMetadata(activePartId);
  const isPartRemoved = removedParts.includes(activePartId);
  const partFaults = ENGINE_FAULTS_CATALOG.filter(
    (f) => f.affectedPart === activePartId && activeFaults.includes(f.id),
  );
  const hasPartFault = partFaults.length > 0;
  const activeLabCase = activeLabCaseId
    ? ASE_LAB_CASES.find((c) => c.id === activeLabCaseId) ?? null
    : null;

  const filteredFaults = ENGINE_FAULTS_CATALOG.filter((f) => f.category === faultTab);

  // Compute live dynamic bench probe reading for the inspected component
  const getLiveProbeReading = (): { label: string; value: string; status: 'PASS' | 'FAULT' | 'REMOVED' } => {
    if (isPartRemoved) {
      return {
        label: partMeta.probeLabel,
        value: 'Open Circuit / Removed on Bench',
        status: 'REMOVED',
      };
    }
    if (hasPartFault) {
      return {
        label: partFaults[0].testMetricLabel,
        value: partFaults[0].faultReading,
        status: 'FAULT',
      };
    }
    switch (activePartId) {
      case 'alternator':
        return {
          label: 'Alternator B+ Bus Output',
          value: `${telemetry.batteryVolts.toFixed(1)} V DC · Ripple < 0.04 V`,
          status: telemetry.batteryVolts < 12.6 && telemetry.engineRunning ? 'FAULT' : 'PASS',
        };
      case 'ignitionCoils':
        return {
          label: 'Secondary Spark Output',
          value: `${telemetry.ignitionCoilKv.toFixed(1)} kV · 8.4 kΩ Nominal`,
          status: 'PASS',
        };
      case 'pistonsRods':
      case 'cylinderHeads': {
        const compFmt = formatPressureFromPsi(telemetry.compressionPsi, unitSystem);
        return {
          label: 'Cylinder Compression Gauge',
          value: `${compFmt.value} ${compFmt.unit} · Leak-Down 2.8%`,
          status: telemetry.compressionPsi < 115 ? 'FAULT' : 'PASS',
        };
      }
      case 'oilPan': {
        const oilP = formatPressureFromBar(telemetry.oilPressureBar, unitSystem);
        const oilT = formatTemp(telemetry.oilTempC, unitSystem);
        return {
          label: 'Main Gallery Oil Pressure',
          value: `${oilP.value} ${oilP.unit} · Oil ${oilT.value}${oilT.unit}`,
          status: telemetry.oilPressureBar < 1.0 && telemetry.engineRunning ? 'FAULT' : 'PASS',
        };
      }
      case 'intakeSystem': {
        const bst = formatPressureFromPsi(telemetry.boostPsi, unitSystem);
        return {
          label: 'MAF & Charge Pressure Seal',
          value: `${bst.value} ${bst.unit} · MAF ${telemetry.airMassFlowGs.toFixed(1)} g/s · AFR ${telemetry.afr.toFixed(1)}:1`,
          status: 'PASS',
        };
      }
      case 'exhaustHeaders': {
        const egt = formatTemp(telemetry.egtC, unitSystem);
        return {
          label: 'Wideband O2 & Exhaust Temp',
          value: `${egt.value} ${egt.unit} · Lambda ${(telemetry.afr / 14.7).toFixed(2)}`,
          status: 'PASS',
        };
      }
      default:
        return {
          label: partMeta.probeLabel,
          value: partMeta.normalSpec,
          status: 'PASS',
        };
    }
  };

  const probe = getLiveProbeReading();

  return (
    <div className="flex flex-col gap-4">
      {/* SECTION 1: 3D Engine Disassembly Parts Tray */}
      <div className="flex flex-col">
        <div className="flex items-center justify-between mb-1.5">
          <span className="text-xs font-semibold text-slate-800 dark:text-slate-200">
            Disassembly Bench ({10 - removedParts.length}/10 Installed)
          </span>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={onStripTopEnd}
              className="px-2 py-0.5 text-[11px] text-slate-700 dark:text-slate-300 bg-slate-100 hover:bg-slate-200 dark:bg-[#1a202c] dark:hover:bg-[#252e40] border border-slate-300 dark:border-white/10 rounded transition-colors cursor-pointer"
            >
              Strip Top-End
            </button>
            <button
              type="button"
              onClick={onReassembleAll}
              disabled={removedParts.length === 0}
              className="flex items-center gap-1 px-2 py-0.5 text-[11px] text-blue-700 dark:text-amber-300 disabled:text-slate-400 dark:disabled:text-slate-600 bg-slate-100 hover:bg-slate-200 dark:bg-[#1a202c] dark:hover:bg-[#252e40] border border-slate-300 dark:border-white/10 rounded transition-colors cursor-pointer disabled:cursor-not-allowed"
            >
              <RotateCcw className="w-3 h-3" />
              Reassemble
            </button>
          </div>
        </div>

        <div className="grid grid-cols-2 gap-1.5 max-h-[172px] overflow-y-auto dock-scroll pr-1">
          {ENGINE_PARTS_CATALOG.map((part) => {
            const removed = removedParts.includes(part.id);
            const selected = activePartId === part.id;
            const faulted =
              !blindExamMode &&
              ENGINE_FAULTS_CATALOG.some(
                (f) => f.affectedPart === part.id && activeFaults.includes(f.id),
              );
            return (
              <div
                key={part.id}
                onClick={() => onSelectPart(part.id)}
                className={`flex items-center justify-between gap-1.5 px-2.5 py-1.5 rounded border text-left transition-colors cursor-pointer ${
                  selected
                    ? 'bg-blue-50 border-blue-600 dark:bg-[#1b2230] dark:border-amber-500/80'
                    : faulted
                      ? 'bg-rose-50 border-rose-300 dark:bg-rose-950/25 dark:border-rose-500/40 hover:border-rose-400'
                      : removed
                        ? 'bg-slate-100 dark:bg-[#0b0e14] border-dashed border-slate-300 dark:border-white/15 opacity-75'
                        : 'bg-white dark:bg-[#0c0f15] border-slate-200 dark:border-white/10 hover:border-slate-400 dark:hover:border-white/25'
                }`}
              >
                <div className="min-w-0">
                  <div className="text-[11px] font-medium text-slate-900 dark:text-slate-100 truncate">
                    {part.name}
                  </div>
                  <div className="text-[10px] text-slate-500 dark:text-slate-400 flex items-center gap-1">
                    <span>{part.system}</span>
                    {faulted && <span className="text-rose-600 dark:text-rose-400 font-semibold">· Fault</span>}
                    {removed && <span className="text-amber-600 dark:text-amber-400">· Off</span>}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    onTogglePartRemoved(part.id);
                  }}
                  className={`px-1.5 py-0.5 text-[10px] font-medium rounded shrink-0 transition-colors cursor-pointer ${
                    removed
                      ? 'bg-blue-600 text-white hover:bg-blue-500 dark:bg-amber-500 dark:text-slate-950 dark:hover:bg-amber-400'
                      : 'bg-slate-100 text-slate-700 hover:bg-slate-200 dark:bg-white/8 dark:text-slate-300 dark:hover:bg-white/18'
                  }`}
                >
                  {removed ? 'Install' : 'Remove'}
                </button>
              </div>
            );
          })}
        </div>
      </div>

      {/* SECTION 2: Selected Component Multimeter & Compression Bench Tester */}
      <div className="bg-slate-50 dark:bg-[#0c0f15] border border-slate-200 dark:border-white/10 rounded p-3 flex flex-col justify-between">
        <div>
          <div className="flex items-center justify-between gap-2">
            <div className="text-xs font-semibold text-slate-900 dark:text-slate-100 truncate">
              {partMeta.name}
            </div>
            <span className="text-[11px] text-slate-500 dark:text-slate-400 font-mono-num shrink-0">
              {partMeta.system} · {isPartRemoved ? 'Removed' : 'Installed'}
            </span>
          </div>
          <p className="text-[11px] text-slate-600 dark:text-slate-400 mt-1 leading-relaxed">
            {isPartRemoved ? partMeta.missingEffect : partMeta.description}
          </p>

          {/* Digital Multimeter / Mechanical Gauge Box */}
          <div className="mt-2.5 pt-2.5 border-t border-slate-200 dark:border-white/10">
            <div className="flex items-center justify-between text-[11px]">
              <span className="text-slate-600 dark:text-slate-400 flex items-center gap-1">
                <Activity className="w-3 h-3 text-cyan-600 dark:text-cyan-400" />
                {probe.label}
              </span>
              <span
                className={`font-mono-num font-semibold ${
                  probe.status === 'PASS'
                    ? 'text-emerald-700 dark:text-emerald-400'
                    : probe.status === 'FAULT'
                      ? 'text-rose-600 dark:text-rose-400'
                      : 'text-amber-600 dark:text-amber-400'
                }`}
              >
                {probe.status === 'PASS'
                  ? 'NOMINAL'
                  : probe.status === 'FAULT'
                    ? 'OUT OF SPEC'
                    : 'OPEN CIRCUIT'}
              </span>
            </div>
            <div className="font-mono-num text-sm font-semibold text-slate-900 dark:text-slate-100 mt-1">
              {probe.value}
            </div>
            <div className="text-[10px] text-slate-500 font-mono-num mt-0.5">
              Factory Tolerance: {partMeta.normalSpec}
            </div>
          </div>
        </div>

        {/* Bench Actions */}
        <div className="flex flex-wrap items-center gap-2 mt-3 pt-2.5 border-t border-slate-200 dark:border-white/10">
          <button
            type="button"
            onClick={() => onTogglePartRemoved(activePartId)}
            className="flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium bg-white hover:bg-slate-100 dark:bg-[#1a202c] dark:hover:bg-[#242d3e] text-slate-800 dark:text-slate-100 border border-slate-300 dark:border-white/12 rounded transition-colors cursor-pointer"
          >
            <Wrench className="w-3.5 h-3.5" />
            {isPartRemoved ? 'Reinstall Part' : 'Disassemble Part'}
          </button>

          {hasPartFault && (
            <button
              type="button"
              onClick={() => onRepairPart(activePartId)}
              className="flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold bg-emerald-600 hover:bg-emerald-500 dark:bg-emerald-500 dark:hover:bg-emerald-400 text-white dark:text-slate-950 rounded transition-colors cursor-pointer"
            >
              <CheckCircle2 className="w-3.5 h-3.5" />
              Replace / Repair
            </button>
          )}

          {!telemetry.engineRunning && (
            <button
              type="button"
              onPointerDown={() => onCrankTestChange(true)}
              onPointerUp={() => onCrankTestChange(false)}
              onPointerLeave={() => onCrankTestChange(false)}
              className={`flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold rounded border transition-colors cursor-pointer select-none ${
                crankTestActive
                  ? 'bg-amber-500 text-slate-950 border-amber-500'
                  : 'bg-amber-50 text-amber-800 border-amber-300 hover:bg-amber-100 dark:bg-amber-500/15 dark:text-amber-300 dark:border-amber-500/40 dark:hover:bg-amber-500/25'
              }`}
            >
              <Power className="w-3.5 h-3.5" />
              Hold Crank Starter
            </button>
          )}
        </div>
      </div>

      {/* SECTION 3: ASE Lab Cases, Blind Exam, Fault Injector & OBD-II Scanner */}
      <div className="flex flex-col">
        <div className="flex items-center justify-between gap-2 mb-1.5">
          <div className="flex items-center gap-0.5 bg-slate-100 dark:bg-[#0b0e14] p-0.5 rounded border border-slate-200 dark:border-white/8">
            <button
              type="button"
              onClick={() => setFaultTab('Labs')}
              className={`flex items-center gap-1 px-2 py-0.5 text-[11px] font-medium rounded transition-colors cursor-pointer ${
                faultTab === 'Labs'
                  ? 'bg-blue-600 text-white dark:bg-amber-500 dark:text-slate-950 font-semibold'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
              }`}
            >
              <BookOpen className="w-3 h-3" />
              Labs
            </button>
            <button
              type="button"
              onClick={() => setFaultTab('Electrical')}
              className={`flex items-center gap-1 px-2 py-0.5 text-[11px] font-medium rounded transition-colors cursor-pointer ${
                faultTab === 'Electrical'
                  ? 'bg-blue-600 text-white dark:bg-amber-500 dark:text-slate-950 font-semibold'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
              }`}
            >
              <Zap className="w-3 h-3" />
              Elec
            </button>
            <button
              type="button"
              onClick={() => setFaultTab('Mechanical')}
              className={`px-2 py-0.5 text-[11px] font-medium rounded transition-colors cursor-pointer ${
                faultTab === 'Mechanical'
                  ? 'bg-blue-600 text-white dark:bg-amber-500 dark:text-slate-950 font-semibold'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
              }`}
            >
              Mech
            </button>
            <button
              type="button"
              onClick={() => setFaultTab('OBD')}
              className={`px-2 py-0.5 text-[11px] font-mono-num font-medium rounded transition-colors cursor-pointer ${
                faultTab === 'OBD'
                  ? 'bg-blue-600 text-white dark:bg-amber-500 dark:text-slate-950 font-semibold'
                  : telemetry.activeDtcs.length > 0
                    ? 'text-rose-600 dark:text-rose-400 hover:text-rose-500'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
              }`}
            >
              OBD ({telemetry.activeDtcs.length})
            </button>
          </div>

          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={onStartBlindExam}
              title="Inject a hidden fault for student practical assessment"
              className={`flex items-center gap-1 px-2 py-0.5 text-[11px] border rounded transition-colors cursor-pointer whitespace-nowrap ${
                blindExamMode
                  ? 'bg-rose-600 text-white border-rose-600 font-semibold'
                  : 'text-slate-700 dark:text-slate-200 bg-slate-100 hover:bg-slate-200 dark:bg-[#1a202c] dark:hover:bg-[#252e40] border-slate-300 dark:border-white/10'
              }`}
            >
              <EyeOff className="w-3 h-3" />
              Blind Exam
            </button>
            {activeFaults.length > 0 && !blindExamMode && (
              <button
                type="button"
                onClick={onClearAllFaults}
                className="px-1.5 py-0.5 text-[11px] text-emerald-700 dark:text-emerald-400 hover:underline cursor-pointer whitespace-nowrap"
              >
                Clear
              </button>
            )}
          </div>
        </div>

        <div className="space-y-1.5 max-h-[172px] overflow-y-auto dock-scroll pr-1">
          {blindExamMode && faultTab !== 'OBD' ? (
            <div className="bg-slate-50 dark:bg-[#0c0f15] border border-slate-200 dark:border-white/10 rounded p-3 text-xs space-y-2">
              <div className="flex items-center justify-between">
                <span className="font-semibold text-rose-600 dark:text-rose-400">
                  Blind Diagnostic Practical Active
                </span>
                <button
                  type="button"
                  onClick={onClearAllFaults}
                  className="text-[11px] text-slate-500 hover:text-slate-900 dark:hover:text-slate-100 underline cursor-pointer"
                >
                  Reveal &amp; Reset
                </button>
              </div>
              <p className="text-[11px] text-slate-600 dark:text-slate-400 leading-relaxed">
                An undisclosed fault has been injected into the test engine. Use the <strong>OBD</strong> scanner,
                live component probe on the center bench, and 3D cutaway inspection to isolate and repair the failed assembly.
              </p>
            </div>
          ) : examSolved && faultTab === 'Labs' ? (
            <div className="bg-emerald-50 dark:bg-emerald-950/30 border border-emerald-300 dark:border-emerald-500/40 rounded p-3 text-xs space-y-1.5">
              <div className="font-semibold text-emerald-800 dark:text-emerald-400">
                Practical Assessment Complete · Fault Repaired
              </div>
              <p className="text-[11px] text-emerald-700 dark:text-slate-300">
                All OBD-II trouble codes cleared and bench probe readings returned within OEM factory tolerances.
              </p>
              <button
                type="button"
                onClick={onStartBlindExam}
                className="mt-1 px-2.5 py-1 text-[11px] font-semibold bg-emerald-600 text-white rounded hover:bg-emerald-500 cursor-pointer"
              >
                Start Next Blind Fault
              </button>
            </div>
          ) : faultTab === 'Labs' ? (
            <>
              {activeLabCase && (
                <div className="bg-blue-50 dark:bg-amber-500/10 border border-blue-200 dark:border-amber-500/30 rounded p-2 text-[11px] text-slate-700 dark:text-slate-200">
                  <div className="font-semibold text-blue-800 dark:text-amber-300">
                    Active Procedure · {activeLabCase.code}
                  </div>
                  <div className="mt-0.5 text-slate-600 dark:text-slate-300 leading-snug">
                    {activeLabCase.procedure}
                  </div>
                </div>
              )}
              {ASE_LAB_CASES.map((lc) => {
                const isCurrent = activeLabCaseId === lc.id;
                return (
                  <div
                    key={lc.id}
                    className={`flex items-center justify-between gap-2 px-2.5 py-1.5 rounded border transition-colors ${
                      isCurrent
                        ? 'bg-blue-50 border-blue-500 dark:bg-[#1a2230] dark:border-amber-500/70'
                        : 'bg-white dark:bg-[#0c0f15] border-slate-200 dark:border-white/10 hover:border-slate-400 dark:hover:border-white/25'
                    }`}
                  >
                    <div className="min-w-0">
                      <div className="text-[11px] font-semibold text-slate-900 dark:text-slate-100 truncate">
                        <span className="font-mono-num text-blue-600 dark:text-amber-400 mr-1.5">{lc.code}</span>
                        {lc.title}
                      </div>
                      <div className="text-[10px] text-slate-500 dark:text-slate-400 truncate mt-0.5">
                        Engine: {lc.engineCode} · {lc.objective}
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => onStartLabCase(lc)}
                      className="px-2 py-1 text-[10px] font-semibold rounded shrink-0 bg-blue-600 hover:bg-blue-500 dark:bg-amber-500 dark:hover:bg-amber-400 text-white dark:text-slate-950 transition-colors cursor-pointer"
                    >
                      Load Lab
                    </button>
                  </div>
                );
              })}
            </>
          ) : faultTab === 'OBD' ? (
            telemetry.activeDtcs.length === 0 ? (
              <div className="bg-slate-50 dark:bg-[#0c0f15] border border-slate-200 dark:border-white/10 rounded p-3 text-xs text-slate-500 dark:text-slate-400">
                <div className="text-emerald-700 dark:text-emerald-400 font-medium">
                  No Active OBD-II Trouble Codes
                </div>
                <p className="text-[11px] text-slate-500 mt-1">
                  All monitored electrical circuits, sensors, and mechanical systems read within factory tolerances.
                </p>
              </div>
            ) : (
              telemetry.activeDtcs.map((dtc, idx) => (
                <button
                  key={`${dtc.code}-${idx}`}
                  type="button"
                  onClick={() => onSelectPart(dtc.sourcePart)}
                  className="w-full text-left px-2.5 py-2 rounded bg-rose-50 dark:bg-rose-950/25 border border-rose-300 dark:border-rose-500/35 hover:border-rose-500 transition-colors cursor-pointer"
                >
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-mono-num font-semibold text-rose-700 dark:text-rose-400 flex items-center gap-1.5">
                      <AlertTriangle className="w-3 h-3" />
                      {dtc.code}
                    </span>
                    <span className="text-[10px] text-slate-500 dark:text-slate-400">
                      {dtc.category} · {dtc.severity}
                    </span>
                  </div>
                  <div className="text-[11px] text-slate-800 dark:text-slate-200 mt-0.5">{dtc.title}</div>
                </button>
              ))
            )
          ) : (
            <>
              <div className="flex items-center justify-end pb-0.5">
                <button
                  type="button"
                  onClick={onInjectRandomFault}
                  className="flex items-center gap-1 text-[11px] text-slate-600 dark:text-slate-300 hover:text-blue-600 dark:hover:text-amber-400 cursor-pointer"
                >
                  <Shuffle className="w-3 h-3" />
                  Inject Random Fault
                </button>
              </div>
              {filteredFaults.map((fault) => {
                const isActive = activeFaults.includes(fault.id);
                return (
                  <div
                    key={fault.id}
                    onClick={() => onSelectPart(fault.affectedPart)}
                    className={`flex items-center justify-between gap-2 px-2.5 py-1.5 rounded border transition-colors cursor-pointer ${
                      isActive
                        ? 'bg-rose-50 border-rose-400 dark:bg-rose-950/30 dark:border-rose-500/50'
                        : 'bg-white dark:bg-[#0c0f15] border-slate-200 dark:border-white/10 hover:border-slate-400 dark:hover:border-white/25'
                    }`}
                  >
                    <div className="min-w-0">
                      <div className="text-[11px] font-medium text-slate-900 dark:text-slate-100 truncate">
                        <span className="font-mono-num text-slate-500 dark:text-slate-400 mr-1.5">
                          {fault.code}
                        </span>
                        {fault.title}
                      </div>
                      <div className="text-[10px] text-slate-500 dark:text-slate-400 truncate mt-0.5">
                        {fault.symptomSummary}
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        onToggleFault(fault.id);
                      }}
                      className={`px-2 py-1 text-[10px] font-semibold rounded shrink-0 transition-colors cursor-pointer ${
                        isActive
                          ? 'bg-emerald-600 text-white hover:bg-emerald-500 dark:bg-emerald-500 dark:text-slate-950 dark:hover:bg-emerald-400'
                          : 'bg-rose-100 text-rose-800 border border-rose-300 hover:bg-rose-200 dark:bg-rose-500/20 dark:text-rose-300 dark:border-rose-500/40 dark:hover:bg-rose-500/30'
                      }`}
                    >
                      {isActive ? 'Fix' : 'Inject'}
                    </button>
                  </div>
                );
              })}
            </>
          )}
        </div>
      </div>
    </div>
  );
};
