import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { getEngineAcousticProfile } from './audio/engineAudio';
import { ControlDock } from './components/ControlDock';
import { ProfileModal } from './components/ProfileModal';
import { ViewportManager } from './scene/ViewportManager';
import {
  downloadEngineeringLabReport,
  formatPower,
  formatPressureFromBar,
  formatPressureFromPsi,
  formatSpeed,
  formatTemp,
  formatTorque,
} from './simulation/engineeringMath';
import {
  computeEngineSpecs,
  ENGINE_PRESETS,
  generateDynoCurve,
} from './simulation/enginePhysics';
import {
  ENGINE_FAULTS_CATALOG,
  getPartMetadata,
  OEM_ENGINE_CATALOG,
} from './simulation/oemEngines';
import {
  deleteProfileFromStorage,
  downloadTelemetryCsv,
  loadSavedProfiles,
  saveProfileToStorage,
} from './simulation/profiles';
import {
  AirFilterType,
  CoolantType,
  DiagnosticLabCase,
  DynoDataPoint,
  EngineConfig,
  EngineFaultId,
  EnginePartId,
  LiveTelemetryFrame,
  MaintenanceState,
  OilGrade,
  PartCalloutScreenPos,
  SparkPlugType,
  ViewportOptions,
  WorkspaceMode,
} from './types/engine';

const INITIAL_TELEMETRY: LiveTelemetryFrame = {
  timestamp: 0,
  rpm: 950,
  throttle: 0,
  load: 0,
  hp: 0,
  torqueNm: 0,
  boostPsi: 0,
  turboRpm: 0,
  afr: 14.7,
  egtC: 320,
  oilTempC: 86,
  coolantTempC: 84,
  oilPressureBar: 2.8,
  cylinderPressureBar: 16,
  volumetricEfficiency: 72,
  bmepBar: 0,
  imepBar: 1.1,
  bsfcGKwh: 0,
  airMassFlowGs: 12.4,
  crankAngleDeg: 0,
  strokePhase: 'Combustion',
  knockDetected: false,
  revLimiterActive: false,
  batteryVolts: 14.2,
  ignitionCoilKv: 32.4,
  compressionPsi: 185,
  engineRunning: true,
  misfireCylinder: null,
  rodKnockActive: false,
  activeDtcs: [],
  speedKmh: 0,
  gear: 1,
  lateralG: 0,
  longitudinalG: 0,
  trackDistanceM: 0,
  lapNumber: 1,
  currentLapTimeS: 0,
  bestLapTimeS: null,
  zeroToSixtyS: null,
  quarterMileTimeS: null,
  quarterMileTrapKmh: null,
  topSpeedKmh: 0,
  wheelSlip: 0,
  backfireIntensity: 0,
};

const NAV_MODES: { id: WorkspaceMode; label: string }[] = [
  { id: 'build', label: 'Engine Build' },
  { id: 'diagnostics', label: 'Diagnostics' },
  { id: 'dyno', label: 'Dyno Bench' },
  { id: 'telemetry', label: 'Lab Analysis' },
  { id: 'track', label: 'Track Test' },
];

export default function App() {
  const canvasMountRef = useRef<HTMLDivElement>(null);
  const managerRef = useRef<ViewportManager | null>(null);

  const [config, setConfig] = useState<EngineConfig>(() => ({ ...ENGINE_PRESETS[0] }));
  const [options, setOptions] = useState<ViewportOptions>({
    cutawayOpacity: 0.36,
    renderShading: 'cutaway',
    explodedAmount: 0,
    slowMotion: 1.0,
    cameraPreset: 'threeQuarter',
    autoDriver: true,
    trackId: 'drag_strip',
    workspaceMode: 'build',
    unitSystem: 'SI',
    correctionStandard: 'SAE_J1349',
    labTheme: 'dark',
    backdropStyle: 'dyno_cell',
    showCallouts: false,
    crankPaused: false,
    manualCrankDeg: 0,
    ignitionOn: true,
  });

  // Disassembly, ASE Labs & Blind Exam State
  const [removedParts, setRemovedParts] = useState<EnginePartId[]>([]);
  const [activeFaults, setActiveFaults] = useState<EngineFaultId[]>([]);
  const [selectedPart, setSelectedPart] = useState<EnginePartId | null>('ignitionCoils');
  const [hoveredPart, setHoveredPart] = useState<EnginePartId | null>(null);
  const [crankTestActive, setCrankTestActive] = useState(false);
  const [activeLabCaseId, setActiveLabCaseId] = useState<string | null>(null);
  const [blindExamMode, setBlindExamMode] = useState(false);
  const [examSolved, setExamSolved] = useState(false);
  const [callouts, setCallouts] = useState<PartCalloutScreenPos[]>([]);

  const [dockCollapsed, setDockCollapsed] = useState(false);
  const [audioEnabled, setAudioEnabled] = useState(false);
  const [audioVolume, setAudioVolume] = useState(0.78);
  const [manualThrottle, setManualThrottle] = useState(0);
  const [telemetry, setTelemetry] = useState<LiveTelemetryFrame>(INITIAL_TELEMETRY);
  const [telemetryHistory, setTelemetryHistory] = useState<LiveTelemetryFrame[]>([]);
  const [livePullPoints, setLivePullPoints] = useState<DynoDataPoint[]>([]);
  const [isPulling, setIsPulling] = useState(false);
  const [baselineCurve, setBaselineCurve] = useState<DynoDataPoint[] | null>(null);
  const [savedProfiles, setSavedProfiles] = useState<EngineConfig[]>(() => loadSavedProfiles());
  const [profileModalOpen, setProfileModalOpen] = useState(false);
  const [contextLost, setContextLost] = useState(false);
  const [maintenance, setMaintenance] = useState<MaintenanceState>({
    oilLifePct: 96,
    oilGrade: '5W-30',
    coolantLifePct: 98,
    coolantType: 'OEM 50/50',
    sparkPlugLifePct: 95,
    sparkPlugType: 'OEM Platinum',
    airFilterLifePct: 97,
    airFilterType: 'OEM Paper',
    odometerKm: 1240,
    lastServiceNote: 'Factory break-in oil & filter service verified',
  });

  const specs = useMemo(() => computeEngineSpecs(config), [config]);
  const theoreticalDynoCurve = useMemo(() => generateDynoCurve(config), [config]);
  const [measuredDynoCurve, setMeasuredDynoCurve] = useState<DynoDataPoint[] | null>(null);

  useEffect(() => {
    setMeasuredDynoCurve(null);
  }, [config]);

  // Sync Tailwind v4 .dark class on <html> for clean dual Light/Dark laboratory theme switching
  useEffect(() => {
    const rootEl = document.documentElement;
    if (options.labTheme === 'dark') {
      rootEl.classList.add('dark');
    } else {
      rootEl.classList.remove('dark');
    }
  }, [options.labTheme]);

  const activeDynoCurve = measuredDynoCurve ?? theoreticalDynoCurve;

  // Mount Three.js Viewport ONCE in dedicated empty ref container
  useEffect(() => {
    const container = canvasMountRef.current;
    if (!container) return;

    const mgr = new ViewportManager(container, config, options, {
      onTelemetry: (frame, pullPts, pulling) => {
        setTelemetry(frame);
        setIsPulling(pulling);
        if (pulling) {
          setLivePullPoints(pullPts);
        }
        setTelemetryHistory((prev) => {
          const next = prev.length >= 140 ? prev.slice(prev.length - 139) : prev;
          return [...next, frame];
        });
      },
      onDynoComplete: (pts) => {
        setIsPulling(false);
        setLivePullPoints([]);
        if (pts.length > 2) {
          setMeasuredDynoCurve(pts);
        }
      },
      onPartSelect: (partId) => {
        if (!partId) return;
        setSelectedPart(partId);
        setOptions((prev) =>
          prev.workspaceMode === 'diagnostics' ? prev : { ...prev, workspaceMode: 'diagnostics' },
        );
        setDockCollapsed(false);
      },
      onPartHover: (partId) => {
        setHoveredPart(partId);
      },
      onCalloutsUpdate: (nextCallouts) => {
        setCallouts(nextCallouts);
      },
      onContextLost: (lost) => setContextLost(lost),
    });

    managerRef.current = mgr;
    return () => {
      mgr.dispose();
      managerRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    managerRef.current?.updateConfig(config);
  }, [config]);

  useEffect(() => {
    managerRef.current?.updateOptions(options);
  }, [options]);

  useEffect(() => {
    managerRef.current?.setDiagnostics(removedParts, activeFaults, selectedPart, crankTestActive);
  }, [removedParts, activeFaults, selectedPart, crankTestActive]);

  useEffect(() => {
    managerRef.current?.setMaintenance(maintenance);
  }, [maintenance]);

  // Subtle realistic fluid & odometer wear during high-RPM load runs
  useEffect(() => {
    if (!telemetry.engineRunning || telemetry.rpm < 2200) return;
    const timer = window.setInterval(() => {
      setMaintenance((prev) => {
        const stress = telemetry.rpm > 6200 ? 0.35 : telemetry.rpm > 4000 ? 0.14 : 0.04;
        return {
          ...prev,
          oilLifePct: Math.max(0, Math.round((prev.oilLifePct - stress) * 10) / 10),
          coolantLifePct: Math.max(0, Math.round((prev.coolantLifePct - stress * 0.35) * 10) / 10),
          sparkPlugLifePct: Math.max(0, Math.round((prev.sparkPlugLifePct - stress * 0.45) * 10) / 10),
          airFilterLifePct: Math.max(0, Math.round((prev.airFilterLifePct - stress * 0.4) * 10) / 10),
          odometerKm: Math.round(prev.odometerKm + (telemetry.speedKmh > 5 ? telemetry.speedKmh / 180 : 0.4)),
        };
      });
    }, 3500);
    return () => window.clearInterval(timer);
  }, [telemetry.engineRunning, telemetry.rpm, telemetry.speedKmh]);

  // Keyboard shortcut 'H' to collapse/expand workbench drawer
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (
        e.target instanceof HTMLInputElement ||
        e.target instanceof HTMLTextAreaElement ||
        e.target instanceof HTMLSelectElement
      ) {
        return;
      }
      if (e.code === 'KeyH') {
        setDockCollapsed((prev) => !prev);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  const handleUpdateConfig = useCallback((patch: Partial<EngineConfig>) => {
    setConfig((prev) => ({ ...prev, ...patch }));
  }, []);

  const handleLoadFullConfig = useCallback((nextCfg: EngineConfig) => {
    setConfig(nextCfg);
    setRemovedParts([]);
    setActiveFaults([]);
    setActiveLabCaseId(null);
    setBlindExamMode(false);
    setExamSolved(false);
  }, []);

  const handleUpdateOptions = useCallback((patch: Partial<ViewportOptions>) => {
    setOptions((prev) => ({ ...prev, ...patch }));
  }, []);

  const handleTogglePartRemoved = useCallback((partId: EnginePartId) => {
    setSelectedPart(partId);
    setRemovedParts((prev) =>
      prev.includes(partId) ? prev.filter((id) => id !== partId) : [...prev, partId],
    );
  }, []);

  const handleStripTopEnd = useCallback(() => {
    setRemovedParts(['ignitionCoils', 'valveCovers', 'intakeSystem', 'cylinderHeads']);
    setSelectedPart('pistonsRods');
  }, []);

  const handleReassembleAll = useCallback(() => {
    setRemovedParts([]);
  }, []);

  const handleToggleFault = useCallback((faultId: EngineFaultId) => {
    setBlindExamMode(false);
    setExamSolved(false);
    setActiveFaults((prev) =>
      prev.includes(faultId) ? prev.filter((id) => id !== faultId) : [...prev, faultId],
    );
  }, []);

  const handleRepairPart = useCallback(
    (partId: EnginePartId) => {
      setActiveFaults((prev) => {
        const remaining = prev.filter((fId) => {
          const def = ENGINE_FAULTS_CATALOG.find((f) => f.id === fId);
          return def?.affectedPart !== partId;
        });
        if (blindExamMode && prev.length > 0 && remaining.length === 0) {
          setBlindExamMode(false);
          setExamSolved(true);
        }
        return remaining;
      });
    },
    [blindExamMode],
  );

  const handleInjectRandomFault = useCallback(() => {
    const candidates = ENGINE_FAULTS_CATALOG.filter((f) => {
      if (activeFaults.includes(f.id)) return false;
      if (f.id === 'boost_leak' && config.aspiration === 'NA') return false;
      return true;
    });
    if (candidates.length === 0) return;
    const picked = candidates[Math.floor(Math.random() * candidates.length)];
    setBlindExamMode(false);
    setExamSolved(false);
    setActiveFaults((prev) => [...prev, picked.id]);
    setSelectedPart(picked.affectedPart);
  }, [activeFaults, config.aspiration]);

  const handleStartBlindExam = useCallback(() => {
    const candidates = ENGINE_FAULTS_CATALOG.filter(
      (f) => !(f.id === 'boost_leak' && config.aspiration === 'NA'),
    );
    const picked = candidates[Math.floor(Math.random() * candidates.length)];
    setRemovedParts([]);
    setActiveLabCaseId(null);
    setExamSolved(false);
    setBlindExamMode(true);
    setActiveFaults([picked.id]);
    setSelectedPart('valveCovers');
  }, [config.aspiration]);

  const handleStartLabCase = useCallback((labCase: DiagnosticLabCase) => {
    const oemMatch = OEM_ENGINE_CATALOG.find((e) => e.engineCode === labCase.engineCode);
    if (oemMatch) {
      setConfig({ ...oemMatch.config });
    }
    setRemovedParts([]);
    setBlindExamMode(false);
    setExamSolved(false);
    setActiveLabCaseId(labCase.id);
    setActiveFaults([...labCase.faults]);
    setSelectedPart(labCase.focusPart);
    setOptions((prev) => ({
      ...prev,
      cutawayOpacity: labCase.targetCutaway,
      crankPaused: false,
    }));
  }, []);

  const handleClearAllFaults = useCallback(() => {
    setActiveFaults([]);
    setBlindExamMode(false);
    setExamSolved(false);
    setActiveLabCaseId(null);
  }, []);

  const handleExportLabReport = useCallback(() => {
    downloadEngineeringLabReport(config, specs, telemetry, activeDynoCurve, options.unitSystem);
  }, [config, specs, telemetry, activeDynoCurve, options.unitSystem]);

  const handlePrimaryAction = useCallback(() => {
    if (options.workspaceMode === 'track') {
      setOptions((prev) => ({ ...prev, ignitionOn: true }));
      managerRef.current?.startOrResetTrackRun();
    } else if (options.workspaceMode === 'diagnostics') {
      setOptions((prev) => ({ ...prev, ignitionOn: true }));
      handleStartBlindExam();
    } else if (options.workspaceMode === 'telemetry') {
      handleExportLabReport();
    } else {
      if (removedParts.length > 0) {
        setRemovedParts([]);
      }
      setOptions((prev) =>
        prev.workspaceMode === 'dyno'
          ? { ...prev, crankPaused: false, ignitionOn: true }
          : { ...prev, workspaceMode: 'dyno', crankPaused: false, ignitionOn: true },
      );
      setDockCollapsed(false);
      managerRef.current?.startDynoPull();
    }
  }, [options.workspaceMode, handleStartBlindExam, handleExportLabReport, removedParts.length]);

  const handleToggleAudio = useCallback(() => {
    const next = managerRef.current?.toggleAudio() ?? false;
    setAudioEnabled(next);
  }, []);

  const handleAudioVolumeChange = useCallback((val: number) => {
    setAudioVolume(val);
    managerRef.current?.setAudioVolume(val);
  }, []);

  const handleManualThrottle = useCallback((val: number) => {
    setManualThrottle(val);
    managerRef.current?.setManualThrottle(val);
  }, []);

  const handleHoldRev = useCallback((holding: boolean) => {
    managerRef.current?.setHoldRev(holding);
  }, []);

  const handleSaveProfile = useCallback(
    (name: string) => {
      const nextCfg: EngineConfig = {
        ...config,
        id: `custom-${Date.now()}`,
        name,
      };
      setConfig(nextCfg);
      const updated = saveProfileToStorage(nextCfg);
      setSavedProfiles(updated);
    },
    [config],
  );

  const handleDeleteProfile = useCallback((id: string) => {
    setSavedProfiles(deleteProfileFromStorage(id));
  }, []);

  const handleExportCsv = useCallback(() => {
    downloadTelemetryCsv(telemetryHistory, config.name);
  }, [telemetryHistory, config.name]);

  // Service & Maintenance Actions (Oil Change, Coolant Flush, Spark Plugs, Air Filter, Track Wear)
  const handleOilChange = useCallback((grade: OilGrade) => {
    setMaintenance((prev) => ({
      ...prev,
      oilGrade: grade,
      oilLifePct: 100,
      lastServiceNote: `Oil & filter changed (${grade} Full Synthetic)`,
    }));
    // Clear oil starvation fault if it was active
    setActiveFaults((prev) => prev.filter((f) => f !== 'oil_starvation'));
  }, []);

  const handleCoolantFlush = useCallback((type: CoolantType) => {
    setMaintenance((prev) => ({
      ...prev,
      coolantType: type,
      coolantLifePct: 100,
      lastServiceNote: `Cooling system flushed & bled (${type})`,
    }));
  }, []);

  const handleSparkPlugService = useCallback((type: SparkPlugType) => {
    setMaintenance((prev) => ({
      ...prev,
      sparkPlugType: type,
      sparkPlugLifePct: 100,
      lastServiceNote: `Spark plugs replaced & gapped (${type})`,
    }));
  }, []);

  const handleAirFilterService = useCallback((type: AirFilterType) => {
    setMaintenance((prev) => ({
      ...prev,
      airFilterType: type,
      airFilterLifePct: 100,
      lastServiceNote: `Air filter serviced (${type})`,
    }));
  }, []);

  const handleFullService = useCallback(() => {
    setMaintenance((prev) => ({
      ...prev,
      oilLifePct: 100,
      coolantLifePct: 100,
      sparkPlugLifePct: 100,
      airFilterLifePct: 100,
      lastServiceNote: `Full major service completed (${prev.oilGrade} + filters & plugs)`,
    }));
    setActiveFaults((prev) => prev.filter((f) => f !== 'oil_starvation'));
  }, []);

  const handleSimulateWear = useCallback(() => {
    setMaintenance((prev) => ({
      ...prev,
      oilLifePct: 16,
      coolantLifePct: 30,
      sparkPlugLifePct: 26,
      airFilterLifePct: 32,
      odometerKm: prev.odometerKm + 8500,
      lastServiceNote: 'Simulated 8,500 km track wear — Oil Change & service overdue',
    }));
  }, []);

  const unit = options.unitSystem;
  const corrMult =
    options.correctionStandard === 'DIN_70020'
      ? 1.016
      : options.correctionStandard === 'UNCORRECTED'
        ? 0.982
        : 1.0;
  const corrLabel =
    options.correctionStandard === 'DIN_70020'
      ? 'DIN 70020'
      : options.correctionStandard === 'UNCORRECTED'
        ? 'Uncorrected'
        : 'SAE J1349';

  const powerFmt = formatPower(telemetry.hp * corrMult, unit);
  const torqueFmt = formatTorque(telemetry.torqueNm * corrMult, unit);
  const oilPFmt = formatPressureFromBar(telemetry.oilPressureBar, unit);
  const boostFmt = formatPressureFromPsi(telemetry.boostPsi, unit);
  const egtFmt = formatTemp(telemetry.egtC, unit);
  const speedFmt = formatSpeed(telemetry.speedKmh, unit);

  const rpmFraction = Math.min(1, telemetry.rpm / Math.max(1, config.revLimiterRpm));
  const isNearRedline = rpmFraction > 0.88;
  const activeRpmSegments = Math.round(rpmFraction * 16);
  const hoveredPartMeta = hoveredPart ? getPartMetadata(hoveredPart) : null;
  const acousticProfile = useMemo(() => getEngineAcousticProfile(config), [config]);

  const activeGearLabel = telemetry.gear === 0 ? 'N' : `${telemetry.gear}`;

  return (
    <div className="flex flex-col w-screen h-screen overflow-hidden bg-slate-100 dark:bg-[#0b0e14] text-slate-900 dark:text-slate-100 select-none">
      {/* Strict 3-Zone Top Bar Contract */}
      <header className="shrink-0 z-30 flex items-center justify-between gap-8 px-6 h-14 bg-white/95 dark:bg-[#0b0e14]/96 border-b border-slate-200 dark:border-white/10">
        {/* Zone 1: Single-line Brand Wordmark */}
        <a
          href="#top"
          onClick={(e) => {
            e.preventDefault();
            handleUpdateOptions({ workspaceMode: 'build' });
          }}
          className="font-display text-lg font-bold tracking-tight text-slate-900 dark:text-slate-100 whitespace-nowrap shrink-0"
        >
          Kinetix Dyno
        </a>

        {/* Zone 2: 5 Clean Single-Line Text Navigation Links */}
        <nav className="flex items-center gap-6 text-sm font-medium overflow-x-auto">
          {NAV_MODES.map((m) => {
            const active = options.workspaceMode === m.id;
            return (
              <button
                key={m.id}
                type="button"
                onClick={() => handleUpdateOptions({ workspaceMode: m.id })}
                className={`py-1 border-b-2 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  active
                    ? 'border-blue-600 text-slate-950 dark:border-amber-500 dark:text-slate-100 font-semibold'
                    : 'border-transparent text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100'
                }`}
              >
                {m.label}
              </button>
            );
          })}
        </nav>

        {/* Zone 3: 1 Primary Action Button */}
        <div className="flex items-center shrink-0">
          <button
            type="button"
            onClick={handlePrimaryAction}
            className="px-4 py-2 text-xs font-semibold text-white dark:text-slate-950 bg-blue-600 hover:bg-blue-500 dark:bg-amber-500 dark:hover:bg-amber-400 rounded transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            {options.workspaceMode === 'track'
              ? 'Launch Run'
              : options.workspaceMode === 'diagnostics'
                ? 'Start Blind Exam'
                : options.workspaceMode === 'telemetry'
                  ? 'Export Lab Report'
                  : isPulling
                    ? 'Pulling Dyno...'
                    : 'Run Dyno Pull'}
          </button>
        </div>
      </header>

      {/* Main Side-by-Side Workspace: Unobstructed 3D Engine Viewport (Left) + Docked Workbench Menu (Right) */}
      <div className="flex-1 min-h-0 flex flex-col lg:flex-row relative overflow-hidden">
        {/* LEFT: Dedicated 3D Engine Viewport Pane */}
        <div className="relative flex-1 min-w-0 min-h-[42vh] lg:min-h-0 h-full overflow-hidden">
          {/* Dedicated Empty WebGL Mount Container */}
          <div ref={canvasMountRef} className="absolute inset-0 w-full h-full" />

          {/* Projected 3D Engineering Callout Pins */}
          {options.showCallouts && options.workspaceMode !== 'track' && (
            <div className="pointer-events-none absolute inset-0 z-10 overflow-hidden">
              {callouts.map((c) => {
                if (!c.visible) return null;
                const meta = getPartMetadata(c.partId);
                const isSelected = selectedPart === c.partId;
                const isFaulted =
                  !blindExamMode &&
                  ENGINE_FAULTS_CATALOG.some(
                    (f) => f.affectedPart === c.partId && activeFaults.includes(f.id),
                  );
                return (
                  <button
                    key={c.partId}
                    type="button"
                    onClick={() => {
                      setSelectedPart(c.partId);
                      setOptions((prev) => ({ ...prev, workspaceMode: 'diagnostics' }));
                      setDockCollapsed(false);
                    }}
                    style={{
                      transform: `translate3d(${c.x}px, ${c.y}px, 0) translate(-50%, -100%)`,
                    }}
                    className={`pointer-events-auto absolute top-0 left-0 px-2 py-0.5 text-[10px] font-mono-num rounded border transition-colors whitespace-nowrap cursor-pointer ${
                      isFaulted
                        ? 'bg-rose-600 text-white border-rose-500 font-semibold'
                        : isSelected
                          ? 'bg-blue-600 text-white border-blue-500 dark:bg-amber-500 dark:text-slate-950 dark:border-amber-400 font-semibold'
                          : 'bg-white/92 text-slate-800 border-slate-300 hover:border-blue-600 dark:bg-[#0e1118]/92 dark:text-slate-200 dark:border-white/20 dark:hover:border-amber-400'
                    }`}
                  >
                    {meta.name}
                    {isFaulted ? ' · FAULT' : ''}
                  </button>
                );
              })}
            </div>
          )}

          {/* Graceful WebGL Context Loss Fallback */}
          {contextLost && (
            <div className="absolute inset-0 z-40 flex items-center justify-center bg-slate-100/95 dark:bg-[#0b0e14]/95">
              <div className="text-center max-w-md px-6">
                <h2 className="font-display text-lg font-semibold text-slate-900 dark:text-slate-100">
                  3D Graphics Context Interrupted
                </h2>
                <p className="text-sm text-slate-600 dark:text-slate-400 mt-2">
                  Waiting for the GPU renderer to restore. Reload the page if the viewport does not recover automatically.
                </p>
              </div>
            </div>
          )}

          {/* Compact Top-Left Live Instrumentation Readout */}
          <div className="absolute top-3 left-4 right-4 z-20 pointer-events-none flex flex-col gap-1.5 max-w-fit">
            <div className="text-xs text-slate-600 dark:text-slate-400 flex items-center gap-2 flex-wrap">
              <span className="font-semibold text-slate-900 dark:text-slate-100">
                {config.brand ? `${config.brand} ${config.vehicleModel ?? ''}` : config.name}
              </span>
              {config.engineCode && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="font-mono-num font-semibold text-blue-700 dark:text-amber-400">
                    {config.engineCode}
                  </span>
                </>
              )}
              <span aria-hidden="true">·</span>
              <span className="font-mono-num">
                {specs.displacementLiters.toFixed(1)}L {config.layout}
              </span>
              <span aria-hidden="true">·</span>
              <span>{acousticProfile.label}</span>
              <span aria-hidden="true">·</span>
              <span className="font-mono-num">
                {telemetry.crankAngleDeg}° CA ({telemetry.strokePhase})
              </span>
            </div>

            <div className="bg-white/94 dark:bg-[#0e1118]/94 border border-slate-300 dark:border-white/12 rounded-md px-3 py-2 flex flex-wrap items-center gap-4 shadow-md">
              <div>
                <div className="text-[10px] text-slate-500 flex items-center justify-between gap-2">
                  <span>
                    {options.crankPaused
                      ? 'Crank Locked'
                      : telemetry.engineRunning
                        ? 'Engine Speed'
                        : crankTestActive
                          ? 'Starter Cranking'
                          : 'Ignition Off'}
                  </span>
                  <span className="font-mono-num text-[9px] text-slate-400 dark:text-slate-500">
                    {config.revLimiterRpm} MAX
                  </span>
                </div>
                <div
                  className={`font-display text-lg font-bold font-mono-num leading-tight ${
                    isNearRedline
                      ? 'text-rose-600 dark:text-rose-400'
                      : 'text-slate-900 dark:text-slate-100'
                  }`}
                >
                  {telemetry.rpm}{' '}
                  <span className="text-[10px] font-sans font-normal text-slate-500">RPM</span>
                </div>
                <div className="flex items-center gap-[2px] mt-1" aria-hidden="true">
                  {Array.from({ length: 16 }).map((_, idx) => {
                    const lit = idx < activeRpmSegments;
                    const segColor =
                      idx >= 13
                        ? lit
                          ? 'bg-rose-500'
                          : 'bg-rose-500/15'
                        : idx >= 10
                          ? lit
                            ? 'bg-amber-500'
                            : 'bg-amber-500/15'
                          : lit
                            ? 'bg-blue-600 dark:bg-emerald-400'
                            : 'bg-slate-200 dark:bg-white/10';
                    return <span key={idx} className={`w-1.5 h-1.5 rounded-[1px] ${segColor}`} />;
                  })}
                </div>
              </div>

              <div className="w-px h-8 bg-slate-200 dark:bg-white/10" />

              <div>
                <div className="text-[10px] text-slate-500">Gear / Drum Spd</div>
                <div className="flex items-baseline gap-2">
                  <span className="font-display text-lg font-bold font-mono-num text-blue-700 dark:text-amber-400 leading-tight">
                    {activeGearLabel}
                  </span>
                  <span className="font-mono-num text-xs text-slate-700 dark:text-slate-300">
                    {speedFmt.value} {speedFmt.unit}
                  </span>
                </div>
                <div className="text-[10px] text-slate-500 dark:text-slate-400 font-mono-num">
                  {telemetry.gear === 0 ? 'Neutral Free-Rev' : config.transmission}
                </div>
              </div>

              <div className="w-px h-8 bg-slate-200 dark:bg-white/10" />

              <div>
                <div className="text-[10px] text-slate-500">Output · {corrLabel}</div>
                <div className="font-mono-num text-xs font-semibold text-amber-600 dark:text-amber-400">
                  {powerFmt.value} {powerFmt.unit} · {torqueFmt.value} {torqueFmt.unit}
                </div>
                <div className="font-mono-num text-[11px] text-slate-500 dark:text-slate-400">
                  {boostFmt.value} {boostFmt.unit} · {egtFmt.value} {egtFmt.unit}
                </div>
              </div>

              <div className="w-px h-8 bg-slate-200 dark:bg-white/10" />

              <div>
                <div className="text-[10px] text-slate-500">Oil / Bus / Life</div>
                <div className="font-mono-num text-xs text-slate-900 dark:text-slate-100 flex items-center gap-1.5">
                  <span
                    className={
                      telemetry.oilPressureBar < 1.2 && telemetry.engineRunning
                        ? 'text-rose-600 dark:text-rose-400 font-semibold'
                        : ''
                    }
                  >
                    {oilPFmt.value} {oilPFmt.unit}
                  </span>
                  <span className="text-slate-400 dark:text-slate-600">/</span>
                  <span
                    className={
                      telemetry.batteryVolts < 12.6 && telemetry.engineRunning
                        ? 'text-rose-600 dark:text-rose-400 font-semibold'
                        : ''
                    }
                  >
                    {telemetry.batteryVolts.toFixed(1)}V
                  </span>
                </div>
                <div
                  className={`font-mono-num text-[11px] ${
                    maintenance.oilLifePct < 25
                      ? 'text-rose-600 dark:text-rose-400 font-semibold'
                      : 'text-slate-500 dark:text-slate-400'
                  }`}
                >
                  Oil {Math.round(maintenance.oilLifePct)}% ({maintenance.oilGrade})
                </div>
              </div>

              {telemetry.activeDtcs.length > 0 && (
                <>
                  <div className="w-px h-8 bg-slate-200 dark:bg-white/10" />
                  <div className="text-xs font-mono-num">
                    <div className="text-rose-600 dark:text-rose-400 font-semibold">
                      {telemetry.activeDtcs.length} Fault{telemetry.activeDtcs.length > 1 ? 's' : ''}
                    </div>
                    <div className="text-[11px] text-slate-600 dark:text-slate-400">
                      {telemetry.activeDtcs[0].code}
                    </div>
                  </div>
                </>
              )}
            </div>

            {/* Interactive 4-Stroke Quick-Jump Strip */}
            {options.workspaceMode !== 'track' && (
              <div className="pointer-events-auto flex flex-wrap items-center gap-2">
                <div className="inline-flex items-center gap-1 bg-white/92 dark:bg-[#0e1118]/92 border border-slate-300 dark:border-white/10 rounded px-2 py-0.5 text-[11px] shadow-xs">
                  {(
                    [
                      { phase: 'Intake', deg: 450, color: 'bg-sky-500', label: '1. Intake' },
                      { phase: 'Compression', deg: 630, color: 'bg-teal-500', label: '2. Comp' },
                      { phase: 'Combustion', deg: 35, color: 'bg-amber-500', label: '3. Power' },
                      { phase: 'Exhaust', deg: 270, color: 'bg-rose-500', label: '4. Exhaust' },
                    ] as const
                  ).map((st) => {
                    const active = telemetry.strokePhase === st.phase;
                    return (
                      <button
                        key={st.phase}
                        type="button"
                        title={`Jump & freeze crankshaft at ${st.label} (${st.deg}° CA)`}
                        onClick={() =>
                          handleUpdateOptions({
                            crankPaused: true,
                            manualCrankDeg: st.deg,
                            renderShading: 'cutaway',
                            cutawayOpacity: Math.min(options.cutawayOpacity, 0.36),
                          })
                        }
                        className={`flex items-center gap-1.5 px-1.5 py-0.5 rounded transition-colors cursor-pointer whitespace-nowrap ${
                          active
                            ? 'bg-slate-900 text-white dark:bg-white/15 dark:text-slate-100 font-semibold'
                            : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
                        }`}
                      >
                        <span className={`w-2 h-2 rounded-xs ${st.color}`} />
                        {st.label}
                      </button>
                    );
                  })}
                </div>
                {hoveredPartMeta && (
                  <span className="text-[11px] text-slate-700 dark:text-slate-300 bg-white/90 dark:bg-[#0e1118]/90 px-2 py-0.5 rounded border border-slate-300 dark:border-white/10">
                    Inspect: {hoveredPartMeta.name} ({hoveredPartMeta.system})
                  </span>
                )}
              </div>
            )}
          </div>

          {/* Slim Floating Viewport Control Strip (centered at bottom of the 3D Engine Pane) */}
          <ControlDock
            renderSection="toolbar"
            collapsed={dockCollapsed}
            onToggleCollapse={() => setDockCollapsed((c) => !c)}
            config={config}
            specs={specs}
            options={options}
            telemetry={telemetry}
            telemetryHistory={telemetryHistory}
            dynoCurve={activeDynoCurve}
            baselineCurve={baselineCurve}
            livePullPoints={livePullPoints}
            isPulling={isPulling}
            audioEnabled={audioEnabled}
            audioVolume={audioVolume}
            manualThrottle={manualThrottle}
            removedParts={removedParts}
            activeFaults={activeFaults}
            selectedPart={selectedPart}
            crankTestActive={crankTestActive}
            activeLabCaseId={activeLabCaseId}
            blindExamMode={blindExamMode}
            examSolved={examSolved}
            maintenance={maintenance}
            onUpdateConfig={handleUpdateConfig}
            onLoadFullConfig={handleLoadFullConfig}
            onUpdateOptions={handleUpdateOptions}
            onToggleAudio={handleToggleAudio}
            onAudioVolumeChange={handleAudioVolumeChange}
            onManualThrottleChange={handleManualThrottle}
            onHoldRevChange={handleHoldRev}
            onSetBaseline={() => setBaselineCurve(activeDynoCurve)}
            onClearBaseline={() => setBaselineCurve(null)}
            onOpenProfiles={() => setProfileModalOpen(true)}
            onExportCsv={handleExportCsv}
            onExportLabReport={handleExportLabReport}
            onResetTrack={() => managerRef.current?.startOrResetTrackRun()}
            onShiftUp={() => managerRef.current?.shiftUp()}
            onShiftDown={() => managerRef.current?.shiftDown()}
            onSetBenchGear={(g) => managerRef.current?.setBenchGear(g)}
            onOilChange={handleOilChange}
            onCoolantFlush={handleCoolantFlush}
            onSparkPlugService={handleSparkPlugService}
            onAirFilterService={handleAirFilterService}
            onFullService={handleFullService}
            onSimulateWear={handleSimulateWear}
            onSelectPart={(p) => setSelectedPart(p)}
            onTogglePartRemoved={handleTogglePartRemoved}
            onStripTopEnd={handleStripTopEnd}
            onReassembleAll={handleReassembleAll}
            onToggleFault={handleToggleFault}
            onRepairPart={handleRepairPart}
            onInjectRandomFault={handleInjectRandomFault}
            onStartBlindExam={handleStartBlindExam}
            onStartLabCase={handleStartLabCase}
            onClearAllFaults={handleClearAllFaults}
            onCrankTestChange={setCrankTestActive}
          />
        </div>

        {/* RIGHT: Docked Side-by-Side Workbench Menu (Engine stays 100% unobstructed on the left!) */}
        {!dockCollapsed && (
          <aside className="shrink-0 w-full lg:w-[430px] xl:w-[470px] max-h-[50vh] lg:max-h-none lg:h-full bg-white dark:bg-[#10131a] border-t lg:border-t-0 lg:border-l border-slate-300 dark:border-white/12 overflow-y-auto z-20">
            <ControlDock
              renderSection="drawer"
              collapsed={dockCollapsed}
              onToggleCollapse={() => setDockCollapsed((c) => !c)}
              config={config}
              specs={specs}
              options={options}
              telemetry={telemetry}
              telemetryHistory={telemetryHistory}
              dynoCurve={activeDynoCurve}
              baselineCurve={baselineCurve}
              livePullPoints={livePullPoints}
              isPulling={isPulling}
              audioEnabled={audioEnabled}
              audioVolume={audioVolume}
              manualThrottle={manualThrottle}
              removedParts={removedParts}
              activeFaults={activeFaults}
              selectedPart={selectedPart}
              crankTestActive={crankTestActive}
              activeLabCaseId={activeLabCaseId}
              blindExamMode={blindExamMode}
              examSolved={examSolved}
              maintenance={maintenance}
              onUpdateConfig={handleUpdateConfig}
              onLoadFullConfig={handleLoadFullConfig}
              onUpdateOptions={handleUpdateOptions}
              onToggleAudio={handleToggleAudio}
              onAudioVolumeChange={handleAudioVolumeChange}
              onManualThrottleChange={handleManualThrottle}
              onHoldRevChange={handleHoldRev}
              onSetBaseline={() => setBaselineCurve(activeDynoCurve)}
              onClearBaseline={() => setBaselineCurve(null)}
              onOpenProfiles={() => setProfileModalOpen(true)}
              onExportCsv={handleExportCsv}
              onExportLabReport={handleExportLabReport}
              onResetTrack={() => managerRef.current?.startOrResetTrackRun()}
              onShiftUp={() => managerRef.current?.shiftUp()}
              onShiftDown={() => managerRef.current?.shiftDown()}
              onSetBenchGear={(g) => managerRef.current?.setBenchGear(g)}
              onOilChange={handleOilChange}
              onCoolantFlush={handleCoolantFlush}
              onSparkPlugService={handleSparkPlugService}
              onAirFilterService={handleAirFilterService}
              onFullService={handleFullService}
              onSimulateWear={handleSimulateWear}
              onSelectPart={(p) => setSelectedPart(p)}
              onTogglePartRemoved={handleTogglePartRemoved}
              onStripTopEnd={handleStripTopEnd}
              onReassembleAll={handleReassembleAll}
              onToggleFault={handleToggleFault}
              onRepairPart={handleRepairPart}
              onInjectRandomFault={handleInjectRandomFault}
              onStartBlindExam={handleStartBlindExam}
              onStartLabCase={handleStartLabCase}
              onClearAllFaults={handleClearAllFaults}
              onCrankTestChange={setCrankTestActive}
            />
          </aside>
        )}
      </div>

      {/* Export / Import / Preset Profile Modal */}
      <ProfileModal
        isOpen={profileModalOpen}
        currentConfig={config}
        savedProfiles={savedProfiles}
        unitSystem={unit}
        onClose={() => setProfileModalOpen(false)}
        onLoadConfig={handleLoadFullConfig}
        onSaveCurrent={handleSaveProfile}
        onDeleteSaved={handleDeleteProfile}
        onExportLabReport={handleExportLabReport}
      />
    </div>
  );
}
