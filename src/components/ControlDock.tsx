import React, { useEffect, useRef, useState } from 'react';
import {
  Camera,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Droplets,
  Eye,
  Flame,
  FolderOpen,
  Gauge,
  Moon,
  PanelRightClose,
  PanelRightOpen,
  Pause,
  Play,
  Power,
  RotateCcw,
  SlidersHorizontal,
  Sun,
  Tag,
  Thermometer,
  Volume2,
  VolumeX,
  Wind,
  Wrench,
} from 'lucide-react';
import { getEngineAcousticProfile } from '../audio/engineAudio';
import {
  formatMass,
  formatPistonSpeed,
  formatPower,
  formatPressureFromBar,
  formatPressureFromPsi,
  formatSpeed,
  formatTemp,
  formatTorque,
} from '../simulation/engineeringMath';
import { OEM_ENGINE_CATALOG } from '../simulation/oemEngines';
import {
  AirFilterType,
  AspirationType,
  BlockFinish,
  CameraPreset,
  CamProfile,
  ChassisPreset,
  ComputedEngineSpecs,
  CoolantType,
  DiagnosticLabCase,
  DynoBackdropStyle,
  DynoDataPoint,
  EngineConfig,
  EngineFaultId,
  EngineLayout,
  EngineOrigin,
  EnginePartId,
  ExhaustType,
  InternalsGrade,
  LiveTelemetryFrame,
  MaintenanceState,
  OilGrade,
  SparkPlugType,
  TrackId,
  TransmissionType,
  ViewportOptions,
} from '../types/engine';
import { DiagnosticsPanel } from './DiagnosticsPanel';
import { DynoChart } from './DynoChart';
import { LiveEquationsPanel, StudentChallengesPanel } from './StudentLabSuite';
import { TelemetryScope } from './TelemetryScope';
import { ValveTimingDiagram } from './ValveTimingDiagram';

interface ControlDockProps {
  renderSection: 'toolbar' | 'drawer';
  collapsed: boolean;
  onToggleCollapse: () => void;
  config: EngineConfig;
  specs: ComputedEngineSpecs;
  options: ViewportOptions;
  telemetry: LiveTelemetryFrame;
  telemetryHistory: LiveTelemetryFrame[];
  dynoCurve: DynoDataPoint[];
  baselineCurve: DynoDataPoint[] | null;
  livePullPoints: DynoDataPoint[];
  isPulling: boolean;
  audioEnabled: boolean;
  audioVolume: number;
  manualThrottle: number;
  removedParts: EnginePartId[];
  activeFaults: EngineFaultId[];
  selectedPart: EnginePartId | null;
  crankTestActive: boolean;
  activeLabCaseId: string | null;
  blindExamMode: boolean;
  examSolved: boolean;
  maintenance: MaintenanceState;
  onUpdateConfig: (patch: Partial<EngineConfig>) => void;
  onLoadFullConfig: (config: EngineConfig) => void;
  onUpdateOptions: (patch: Partial<ViewportOptions>) => void;
  onToggleAudio: () => void;
  onAudioVolumeChange: (val: number) => void;
  onManualThrottleChange: (val: number) => void;
  onHoldRevChange: (holding: boolean) => void;
  onSetBaseline: () => void;
  onClearBaseline: () => void;
  onOpenProfiles: () => void;
  onExportCsv: () => void;
  onExportLabReport: () => void;
  onResetTrack: () => void;
  onShiftUp: () => void;
  onShiftDown: () => void;
  onSetBenchGear: (gear: number) => void;
  onOilChange: (grade: OilGrade) => void;
  onCoolantFlush: (type: CoolantType) => void;
  onSparkPlugService: (type: SparkPlugType) => void;
  onAirFilterService: (type: AirFilterType) => void;
  onFullService: () => void;
  onSimulateWear: () => void;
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

const LAYOUTS: EngineLayout[] = ['I4', 'I6', 'V6', 'V8'];
const ASPIRATIONS: { id: AspirationType; label: string }[] = [
  { id: 'NA', label: 'Natural' },
  { id: 'Turbo', label: 'Turbo' },
  { id: 'TwinTurbo', label: 'Twin Turbo' },
  { id: 'Supercharger', label: 'Blower' },
];
const CAMS: CamProfile[] = ['Street', 'Sport', 'Race'];
const INTERNALS: InternalsGrade[] = ['Cast', 'Forged', 'Titanium'];
const EXHAUSTS: { id: ExhaustType; label: string }[] = [
  { id: 'CastManifold', label: 'Cast Iron' },
  { id: 'Tubular421', label: '4-2-1 Steel' },
  { id: 'TitaniumEqual', label: 'Ti Equal' },
];
const FINISHES: { id: BlockFinish; swatch: string; label: string }[] = [
  { id: 'Aluminum', swatch: '#cbd5e1', label: 'Alu' },
  { id: 'Crimson', swatch: '#b91c1c', label: 'Red' },
  { id: 'Gunmetal', swatch: '#3f4756', label: 'Grey' },
  { id: 'Gold', swatch: '#d97706', label: 'Gold' },
  { id: 'Carbon', swatch: '#181c24', label: 'Carb' },
];
const TRANSMISSIONS: TransmissionType[] = ['7-Speed DCT', '6-Speed Sequential', '5-Speed Drag'];
const CHASSIS_LIST: ChassisPreset[] = ['Track Lightweight', 'GT Coupe', 'Street Muscle'];
const TRACKS: { id: TrackId; label: string; detail: string }[] = [
  { id: 'drag_strip', label: 'Quarter-Mile Drag', detail: '402m Strip' },
  { id: 'apex_circuit', label: 'Apex Circuit', detail: '1.8 km GP Loop' },
  { id: 'salt_flats', label: 'Salt Flats Vmax', detail: 'Top Speed Run' },
];
const OIL_GRADES: { id: OilGrade; note: string }[] = [
  { id: '0W-20', note: 'Low Friction' },
  { id: '5W-30', note: 'OEM Street' },
  { id: '5W-40', note: 'Euro / Turbo' },
  { id: '10W-60', note: 'Track Race' },
];
const COOLANT_TYPES: CoolantType[] = ['OEM 50/50', 'Water Wetter'];
const SPARK_PLUG_TYPES: SparkPlugType[] = ['OEM Platinum', 'Iridium Cold'];
const AIR_FILTER_TYPES: AirFilterType[] = ['OEM Paper', 'High-Flow Cone'];

function lifeBarColor(pct: number): string {
  if (pct < 28) return 'bg-rose-500';
  if (pct < 55) return 'bg-amber-500';
  return 'bg-emerald-500';
}

export const ControlDock: React.FC<ControlDockProps> = ({
  renderSection,
  collapsed,
  onToggleCollapse,
  config,
  specs,
  options,
  telemetry,
  telemetryHistory,
  dynoCurve,
  baselineCurve,
  livePullPoints,
  isPulling,
  audioEnabled,
  audioVolume,
  manualThrottle,
  removedParts,
  activeFaults,
  selectedPart,
  crankTestActive,
  activeLabCaseId,
  blindExamMode,
  examSolved,
  maintenance,
  onUpdateConfig,
  onLoadFullConfig,
  onUpdateOptions,
  onToggleAudio,
  onAudioVolumeChange,
  onManualThrottleChange,
  onHoldRevChange,
  onSetBaseline,
  onClearBaseline,
  onOpenProfiles,
  onExportCsv,
  onExportLabReport,
  onResetTrack,
  onShiftUp,
  onShiftDown,
  onSetBenchGear,
  onOilChange,
  onCoolantFlush,
  onSparkPlugService,
  onAirFilterService,
  onFullService,
  onSimulateWear,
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
  const [buildSubTab, setBuildSubTab] = useState<'build' | 'service'>('build');
  const [labSubTab, setLabSubTab] = useState<'scope' | 'equations' | 'valvetiming' | 'challenges'>('scope');
  const [originFilter, setOriginFilter] = useState<'ALL' | EngineOrigin>('ALL');
  const [viewMenuOpen, setViewMenuOpen] = useState(false);
  const [oemMenuOpen, setOemMenuOpen] = useState(false);
  const [selectedOilGrade, setSelectedOilGrade] = useState<OilGrade>(maintenance.oilGrade);
  const [selectedCoolant, setSelectedCoolant] = useState<CoolantType>(maintenance.coolantType);
  const [selectedPlugs, setSelectedPlugs] = useState<SparkPlugType>(maintenance.sparkPlugType);
  const [selectedFilter, setSelectedFilter] = useState<AirFilterType>(maintenance.airFilterType);
  const viewMenuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    setSelectedOilGrade(maintenance.oilGrade);
    setSelectedCoolant(maintenance.coolantType);
    setSelectedPlugs(maintenance.sparkPlugType);
    setSelectedFilter(maintenance.airFilterType);
  }, [
    maintenance.oilGrade,
    maintenance.coolantType,
    maintenance.sparkPlugType,
    maintenance.airFilterType,
  ]);

  useEffect(() => {
    if (!viewMenuOpen) return;
    const handleClickOutside = (e: MouseEvent) => {
      if (viewMenuRef.current && !viewMenuRef.current.contains(e.target as Node)) {
        setViewMenuOpen(false);
      }
    };
    const handleEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setViewMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    window.addEventListener('keydown', handleEsc);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      window.removeEventListener('keydown', handleEsc);
    };
  }, [viewMenuOpen]);

  const isTrack = options.workspaceMode === 'track';
  const unit = options.unitSystem;
  const acousticProfile = getEngineAcousticProfile(config);
  const acousticLabel = acousticProfile.label;
  const filteredOemCatalog =
    originFilter === 'ALL'
      ? OEM_ENGINE_CATALOG
      : OEM_ENGINE_CATALOG.filter((entry) => entry.origin === originFilter);
  const matchedOemIndex = OEM_ENGINE_CATALOG.findIndex(
    (entry) => entry.engineCode === config.engineCode && entry.brand === config.brand,
  );
  const matchedOem = matchedOemIndex >= 0 ? OEM_ENGINE_CATALOG[matchedOemIndex] : null;

  const cycleOemEngine = (dir: -1 | 1) => {
    const list = filteredOemCatalog.length > 0 ? filteredOemCatalog : OEM_ENGINE_CATALOG;
    const curIdx = list.findIndex(
      (entry) => entry.engineCode === config.engineCode && entry.brand === config.brand,
    );
    const baseIdx = curIdx >= 0 ? curIdx : 0;
    const nextIdx = (baseIdx + dir + list.length) % list.length;
    onLoadFullConfig({ ...list[nextIdx].config });
  };

  const handleSelectOriginFilter = (nextOrigin: 'ALL' | EngineOrigin) => {
    setOriginFilter(nextOrigin);
    if (nextOrigin !== 'ALL') {
      const subset = OEM_ENGINE_CATALOG.filter((entry) => entry.origin === nextOrigin);
      const currentMatches = subset.some(
        (entry) => entry.engineCode === config.engineCode && entry.brand === config.brand,
      );
      if (!currentMatches && subset.length > 0) {
        onLoadFullConfig({ ...subset[0].config });
      }
      if (nextOrigin === 'JDM' && options.backdropStyle === 'dyno_cell') {
        onUpdateOptions({ backdropStyle: 'jdm_garage' });
      }
    }
  };

  const isOemModified =
    !!matchedOem &&
    (matchedOem.config.layout !== config.layout ||
      matchedOem.config.boreMm !== config.boreMm ||
      matchedOem.config.strokeMm !== config.strokeMm ||
      Math.abs(matchedOem.config.compressionRatio - config.compressionRatio) > 0.05 ||
      matchedOem.config.aspiration !== config.aspiration ||
      matchedOem.config.camProfile !== config.camProfile ||
      matchedOem.config.internals !== config.internals ||
      matchedOem.config.exhaust !== config.exhaust);

  const benchCameras: { id: CameraPreset; label: string }[] = [
    { id: 'threeQuarter', label: '3/4' },
    { id: 'front', label: 'Front' },
    { id: 'top', label: 'Top' },
    { id: 'exhaust', label: 'Exhaust' },
  ];
  const trackCameras: { id: CameraPreset; label: string }[] = [
    { id: 'chase', label: 'Chase' },
    { id: 'hood', label: 'Hood' },
  ];

  const isCutaway = options.renderShading !== 'solid';
  const peakPowerFmt = formatPower(specs.peakHp, unit);
  const peakTorqueFmt = formatTorque(specs.peakTorqueNm, unit);
  const engWeightFmt = formatMass(specs.engineWeightKg, unit);
  const chassisWeightFmt = formatMass(specs.chassisWeightKg, unit);
  const pistonSpeedFmt = formatPistonSpeed(specs.meanPistonSpeedAtRedlineMs, unit);
  const topSpeedFmt = formatSpeed(telemetry.topSpeedKmh, unit);
  const drumSpeedFmt = formatSpeed(telemetry.speedKmh, unit);
  const targetBoostFmt = formatPressureFromPsi(config.targetBoostBar * 14.5038, unit);
  const oilPFmt = formatPressureFromBar(telemetry.oilPressureBar, unit);
  const oilTFmt = formatTemp(telemetry.oilTempC, unit);
  const coolTFmt = formatTemp(telemetry.coolantTempC, unit);

  const activeGearLabel = telemetry.gear === 0 ? 'N' : `${telemetry.gear}`;
  const serviceWarning =
    maintenance.oilLifePct < 30 ||
    maintenance.coolantLifePct < 35 ||
    maintenance.sparkPlugLifePct < 35 ||
    maintenance.airFilterLifePct < 35;

  // ============================================================================
  // SECTION A: SLIM VIEWPORT FLOATING TOOLBAR (BOTTOM OF LEFT 3D ENGINE PANE)
  // ============================================================================
  if (renderSection === 'toolbar') {
    return (
      <div className="absolute bottom-3 left-1/2 -translate-x-1/2 z-20 max-w-[calc(100%-24px)] pointer-events-auto">
        <div className="relative flex flex-wrap items-center justify-center gap-1.5 bg-white/95 dark:bg-[#10131a]/96 border border-slate-300 dark:border-white/12 rounded-md px-2.5 py-1.5 shadow-lg">
          {!isTrack ? (
            <>
              {/* Ignition Switch */}
              <button
                type="button"
                onClick={() => onUpdateOptions({ ignitionOn: !options.ignitionOn, crankPaused: false })}
                title={
                  options.ignitionOn
                    ? 'Turn Ignition OFF (cuts fuel & spark to test spin-down or starter crank)'
                    : 'Turn Ignition ON (fires engine with startup flare)'
                }
                className={`flex items-center gap-1 px-2 py-1 text-xs font-semibold rounded border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  options.ignitionOn
                    ? 'bg-emerald-50 border-emerald-300 text-emerald-800 dark:bg-emerald-500/15 dark:border-emerald-500/40 dark:text-emerald-300'
                    : 'bg-rose-50 border-rose-300 text-rose-700 dark:bg-rose-500/15 dark:border-rose-500/40 dark:text-rose-300'
                }`}
              >
                <Power className="w-3 h-3" />
                {options.ignitionOn ? 'Ign ON' : 'Ign OFF'}
              </button>

              {options.ignitionOn ? (
                <button
                  type="button"
                  onPointerDown={() => onHoldRevChange(true)}
                  onPointerUp={() => onHoldRevChange(false)}
                  onPointerLeave={() => onHoldRevChange(false)}
                  className="flex items-center gap-1 px-2.5 py-1 text-xs font-semibold bg-blue-50 hover:bg-blue-100 text-blue-700 border border-blue-300 dark:bg-amber-500/15 dark:hover:bg-amber-500/25 dark:text-amber-400 dark:border-amber-500/40 rounded transition-colors whitespace-nowrap shrink-0 cursor-pointer select-none"
                >
                  <Gauge className="w-3.5 h-3.5" />
                  Rev
                </button>
              ) : (
                <button
                  type="button"
                  onPointerDown={() => onCrankTestChange(true)}
                  onPointerUp={() => onCrankTestChange(false)}
                  onPointerLeave={() => onCrankTestChange(false)}
                  className={`flex items-center gap-1 px-2.5 py-1 text-xs font-semibold rounded border transition-colors whitespace-nowrap shrink-0 cursor-pointer select-none ${
                    crankTestActive
                      ? 'bg-blue-600 border-blue-600 text-white dark:bg-amber-500 dark:border-amber-500 dark:text-slate-950'
                      : 'bg-blue-50 hover:bg-blue-100 text-blue-700 border-blue-300 dark:bg-amber-500/15 dark:hover:bg-amber-500/25 dark:text-amber-300 dark:border-amber-500/40'
                  }`}
                >
                  <Play className="w-3 h-3" />
                  Crank
                </button>
              )}

              <div className="flex items-center gap-1.5 px-1 shrink-0">
                <span className="text-[11px] text-slate-500 dark:text-slate-400 whitespace-nowrap">
                  Throttle
                </span>
                <input
                  type="range"
                  min={0}
                  max={1}
                  step={0.01}
                  value={manualThrottle}
                  onChange={(e) => onManualThrottleChange(parseFloat(e.target.value))}
                  aria-label="Manual throttle position"
                  className="dyno-slider w-14"
                />
              </div>

              <div className="w-px h-4 bg-slate-200 dark:bg-white/10 shrink-0" />

              {/* Compact Live Gear Shifter (Q / E) */}
              <div
                className="flex items-center bg-slate-100 dark:bg-[#0b0e14] border border-slate-200 dark:border-white/10 rounded shrink-0"
                title="Shift bench gearbox (Keyboard: Q = Downshift, E = Upshift)"
              >
                <button
                  type="button"
                  onClick={onShiftDown}
                  className="px-1.5 py-1 text-xs font-semibold text-slate-700 dark:text-slate-300 hover:text-blue-600 dark:hover:text-amber-400 cursor-pointer"
                  aria-label="Shift down"
                >
                  −
                </button>
                <span className="px-1.5 text-xs font-mono-num font-bold text-blue-700 dark:text-amber-400 min-w-[22px] text-center">
                  {activeGearLabel}
                </span>
                <button
                  type="button"
                  onClick={onShiftUp}
                  className="px-1.5 py-1 text-xs font-semibold text-slate-700 dark:text-slate-300 hover:text-blue-600 dark:hover:text-amber-400 cursor-pointer"
                  aria-label="Shift up"
                >
                  +
                </button>
              </div>

              <div className="w-px h-4 bg-slate-200 dark:bg-white/10 shrink-0" />

              {/* Crank Step / Slow Motion */}
              <button
                type="button"
                onClick={() =>
                  onUpdateOptions({
                    crankPaused: !options.crankPaused,
                    manualCrankDeg: telemetry.crankAngleDeg,
                  })
                }
                title="Pause crankshaft rotation to step through 0°–720° cycle manually"
                className={`flex items-center gap-1 px-2 py-1 text-xs font-medium rounded transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  options.crankPaused
                    ? 'bg-blue-600 text-white dark:bg-amber-500 dark:text-slate-950 font-semibold'
                    : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                {options.crankPaused ? <Play className="w-3 h-3" /> : <Pause className="w-3 h-3" />}
                {options.crankPaused ? 'Resume' : 'Step'}
              </button>

              {options.crankPaused ? (
                <div className="flex items-center gap-1.5 px-1 shrink-0">
                  <input
                    type="range"
                    min={0}
                    max={720}
                    step={2}
                    value={options.manualCrankDeg}
                    onChange={(e) => onUpdateOptions({ manualCrankDeg: Number(e.target.value) })}
                    aria-label="Crankshaft angle degrees"
                    className="dyno-slider w-16"
                  />
                  <span className="text-[11px] font-mono-num text-blue-700 dark:text-amber-400 w-9">
                    {options.manualCrankDeg}°
                  </span>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() =>
                    onUpdateOptions({ slowMotion: options.slowMotion < 0.5 ? 1.0 : 0.14 })
                  }
                  title="Toggle 0.14x slow-motion valvetrain & piston study speed"
                  className={`px-1.5 py-1 text-xs font-mono-num rounded transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    options.slowMotion < 0.5
                      ? 'bg-blue-100 text-blue-800 border border-blue-300 dark:bg-amber-500/20 dark:text-amber-300 dark:border-amber-500/40'
                      : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100 border border-transparent'
                  }`}
                >
                  {options.slowMotion < 0.5 ? '0.14x' : '1.0x'}
                </button>
              )}

              <button
                type="button"
                onClick={() => {
                  const nextShading =
                    options.renderShading === 'cutaway'
                      ? 'solid'
                      : options.renderShading === 'solid'
                        ? 'xray'
                        : 'cutaway';
                  onUpdateOptions({
                    renderShading: nextShading,
                    cutawayOpacity: nextShading === 'solid' ? 1.0 : 0.36,
                  });
                }}
                title="Cycle 3D CAD shading: Cutaway -> Solid -> X-Ray"
                className={`flex items-center gap-1 px-2 py-1 text-xs font-medium rounded transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  isCutaway
                    ? 'bg-cyan-50 text-cyan-800 border border-cyan-300 dark:bg-cyan-500/20 dark:text-cyan-300 dark:border-cyan-500/40'
                    : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white border border-transparent'
                }`}
              >
                <Eye className="w-3.5 h-3.5" />
                {options.renderShading === 'xray'
                  ? 'X-Ray'
                  : options.renderShading === 'solid'
                    ? 'Solid'
                    : 'Cutaway'}
              </button>
            </>
          ) : (
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={onResetTrack}
                className="flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-slate-700 dark:text-slate-200 hover:text-blue-600 dark:hover:text-amber-400 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                Reset Run
              </button>
              <button
                type="button"
                onClick={() => onUpdateOptions({ autoDriver: !options.autoDriver })}
                className={`px-2.5 py-1 text-xs font-medium rounded transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  options.autoDriver
                    ? 'bg-blue-600 text-white dark:bg-amber-500/20 dark:text-amber-300 dark:border dark:border-amber-500/40'
                    : 'bg-slate-100 text-slate-700 dark:bg-[#1a1f2b] dark:text-slate-300 border border-slate-300 dark:border-white/10'
                }`}
              >
                {options.autoDriver ? 'Auto-Driver' : 'Manual WASD'}
              </button>
            </div>
          )}

          <div className="w-px h-4 bg-slate-200 dark:bg-white/10 shrink-0" />

          {/* Genuine Engine Acoustic Toggle */}
          <button
            type="button"
            onClick={onToggleAudio}
            className={`flex items-center gap-1 px-2 py-1 text-xs rounded transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              audioEnabled
                ? 'bg-blue-50 text-blue-700 border border-blue-300 dark:bg-amber-500/15 dark:text-amber-300 dark:border-amber-500/40 font-semibold'
                : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-slate-100 border border-transparent'
            }`}
            aria-label={audioEnabled ? 'Mute engine audio' : 'Enable engine audio'}
          >
            {audioEnabled ? <Volume2 className="w-3.5 h-3.5" /> : <VolumeX className="w-3.5 h-3.5" />}
            Sound
          </button>

          {/* Consolidated View & Lab Preferences Popover */}
          <div className="relative shrink-0" ref={viewMenuRef}>
            <button
              type="button"
              onClick={() => setViewMenuOpen((prev) => !prev)}
              className={`flex items-center gap-1 px-2 py-1 text-xs font-medium rounded border transition-colors whitespace-nowrap cursor-pointer ${
                viewMenuOpen
                  ? 'bg-slate-100 border-slate-400 text-slate-900 dark:bg-white/14 dark:border-white/25 dark:text-white'
                  : 'border-transparent text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-white/8'
              }`}
            >
              <SlidersHorizontal className="w-3.5 h-3.5" />
              View
            </button>

            {viewMenuOpen && (
              <div className="absolute bottom-full right-0 mb-2 w-80 bg-white dark:bg-[#10131a] border border-slate-300 dark:border-white/14 rounded-lg shadow-2xl p-3.5 space-y-3 z-40">
                {!isTrack && (
                  <div>
                    <div className="text-[11px] font-semibold text-slate-500 dark:text-slate-400 mb-1.5">
                      Test-Cell Background
                    </div>
                    <div className="grid grid-cols-3 gap-1 bg-slate-100 dark:bg-[#0b0e14] p-1 rounded border border-slate-200 dark:border-white/8">
                      {(
                        [
                          { id: 'dyno_cell', label: 'OEM Dyno' },
                          { id: 'jdm_garage', label: 'JDM Bay' },
                          { id: 'studio_clean', label: 'Studio' },
                        ] as { id: DynoBackdropStyle; label: string }[]
                      ).map((b) => (
                        <button
                          key={b.id}
                          type="button"
                          onClick={() => onUpdateOptions({ backdropStyle: b.id })}
                          className={`py-1 text-xs rounded transition-colors cursor-pointer ${
                            options.backdropStyle === b.id
                              ? 'bg-blue-600 text-white dark:bg-amber-500 dark:text-slate-950 font-semibold'
                              : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
                          }`}
                        >
                          {b.label}
                        </button>
                      ))}
                    </div>
                  </div>
                )}

                {!isTrack && (
                  <div>
                    <div className="flex items-center justify-between text-[11px] mb-1">
                      <span className="font-semibold text-slate-500 dark:text-slate-400">
                        Exploded Assembly View
                      </span>
                      <span className="font-mono-num text-slate-700 dark:text-slate-200">
                        {Math.round(options.explodedAmount * 100)}%
                      </span>
                    </div>
                    <input
                      type="range"
                      min={0}
                      max={1}
                      step={0.01}
                      value={options.explodedAmount}
                      onChange={(e) => onUpdateOptions({ explodedAmount: parseFloat(e.target.value) })}
                      aria-label="Exploded view separation"
                      className="dyno-slider"
                    />
                  </div>
                )}

                {!isTrack && (
                  <div>
                    <div className="text-[11px] font-semibold text-slate-500 dark:text-slate-400 mb-1.5">
                      Inspection Shading
                    </div>
                    <div className="grid grid-cols-3 gap-1 bg-slate-100 dark:bg-[#0b0e14] p-1 rounded border border-slate-200 dark:border-white/8">
                      {(
                        [
                          { id: 'solid', label: 'Solid PBR' },
                          { id: 'cutaway', label: 'Cutaway' },
                          { id: 'xray', label: 'X-Ray CAD' },
                        ] as const
                      ).map((s) => (
                        <button
                          key={s.id}
                          type="button"
                          onClick={() =>
                            onUpdateOptions({
                              renderShading: s.id,
                              cutawayOpacity: s.id === 'solid' ? 1.0 : 0.36,
                            })
                          }
                          className={`py-1 text-xs rounded transition-colors cursor-pointer ${
                            options.renderShading === s.id
                              ? 'bg-blue-600 text-white dark:bg-amber-500 dark:text-slate-950 font-semibold'
                              : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
                          }`}
                        >
                          {s.label}
                        </button>
                      ))}
                    </div>
                  </div>
                )}

                <div>
                  <div className="flex items-center gap-1.5 text-[11px] font-semibold text-slate-500 dark:text-slate-400 mb-1.5">
                    <Camera className="w-3.5 h-3.5" />
                    Camera Angle
                  </div>
                  <div
                    className={`grid gap-1 bg-slate-100 dark:bg-[#0b0e14] p-1 rounded border border-slate-200 dark:border-white/8 ${
                      isTrack ? 'grid-cols-2' : 'grid-cols-4'
                    }`}
                  >
                    {(isTrack ? trackCameras : benchCameras).map((cam) => (
                      <button
                        key={cam.id}
                        type="button"
                        onClick={() => onUpdateOptions({ cameraPreset: cam.id })}
                        className={`py-1 text-xs rounded transition-colors cursor-pointer ${
                          options.cameraPreset === cam.id
                            ? 'bg-white text-slate-900 shadow-xs dark:bg-white/15 dark:text-white font-semibold'
                            : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
                        }`}
                      >
                        {cam.label}
                      </button>
                    ))}
                  </div>
                </div>

                <div>
                  <div className="text-[11px] font-semibold text-slate-500 dark:text-slate-400 mb-1">
                    Dyno Correction Standard
                  </div>
                  <div className="grid grid-cols-3 gap-1 bg-slate-100 dark:bg-[#0b0e14] p-0.5 rounded border border-slate-200 dark:border-white/8">
                    {(
                      [
                        { id: 'SAE_J1349', label: 'SAE J1349' },
                        { id: 'DIN_70020', label: 'DIN 70020' },
                        { id: 'UNCORRECTED', label: 'Raw' },
                      ] as const
                    ).map((std) => (
                      <button
                        key={std.id}
                        type="button"
                        onClick={() => onUpdateOptions({ correctionStandard: std.id })}
                        className={`py-1 text-[11px] font-mono-num rounded transition-colors cursor-pointer ${
                          options.correctionStandard === std.id
                            ? 'bg-white text-slate-900 shadow-xs dark:bg-white/15 dark:text-white font-semibold'
                            : 'text-slate-600 dark:text-slate-400'
                        }`}
                      >
                        {std.label}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <div className="text-[11px] font-semibold text-slate-500 dark:text-slate-400 mb-1">
                      Units Standard
                    </div>
                    <div className="grid grid-cols-2 gap-1 bg-slate-100 dark:bg-[#0b0e14] p-0.5 rounded border border-slate-200 dark:border-white/8">
                      {(['SI', 'Imperial'] as const).map((u) => (
                        <button
                          key={u}
                          type="button"
                          onClick={() => onUpdateOptions({ unitSystem: u })}
                          className={`py-1 text-[11px] font-mono-num rounded transition-colors cursor-pointer ${
                            unit === u
                              ? 'bg-white text-slate-900 shadow-xs dark:bg-white/15 dark:text-white font-semibold'
                              : 'text-slate-600 dark:text-slate-400'
                          }`}
                        >
                          {u === 'SI' ? 'SI' : 'SAE'}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div>
                    <div className="text-[11px] font-semibold text-slate-500 dark:text-slate-400 mb-1">
                      Studio Theme
                    </div>
                    <div className="grid grid-cols-2 gap-1 bg-slate-100 dark:bg-[#0b0e14] p-0.5 rounded border border-slate-200 dark:border-white/8">
                      <button
                        type="button"
                        onClick={() => onUpdateOptions({ labTheme: 'dark' })}
                        className={`flex items-center justify-center gap-1 py-1 text-[11px] rounded transition-colors cursor-pointer ${
                          options.labTheme === 'dark'
                            ? 'bg-white text-slate-900 shadow-xs dark:bg-white/15 dark:text-white font-semibold'
                            : 'text-slate-600 dark:text-slate-400'
                        }`}
                      >
                        <Moon className="w-3 h-3" />
                        Dark
                      </button>
                      <button
                        type="button"
                        onClick={() => onUpdateOptions({ labTheme: 'light' })}
                        className={`flex items-center justify-center gap-1 py-1 text-[11px] rounded transition-colors cursor-pointer ${
                          options.labTheme === 'light'
                            ? 'bg-white text-slate-900 shadow-xs dark:bg-white/15 dark:text-white font-semibold'
                            : 'text-slate-600 dark:text-slate-400'
                        }`}
                      >
                        <Sun className="w-3 h-3" />
                        Light
                      </button>
                    </div>
                  </div>
                </div>

                {!isTrack && (
                  <div className="flex items-center justify-between pt-2 border-t border-slate-200 dark:border-white/10">
                    <div className="flex items-center gap-1.5 text-xs text-slate-700 dark:text-slate-300">
                      <Tag className="w-3.5 h-3.5 text-slate-500 dark:text-slate-400" />
                      3D Part Callouts
                    </div>
                    <button
                      type="button"
                      onClick={() => onUpdateOptions({ showCallouts: !options.showCallouts })}
                      className={`px-2.5 py-1 text-[11px] font-semibold rounded border transition-colors cursor-pointer ${
                        options.showCallouts
                          ? 'bg-blue-600 border-blue-600 text-white dark:bg-amber-500 dark:border-amber-500 dark:text-slate-950'
                          : 'bg-slate-100 border-slate-300 text-slate-600 dark:bg-[#0b0e14] dark:border-white/12 dark:text-slate-400'
                      }`}
                    >
                      {options.showCallouts ? 'Visible' : 'Hidden'}
                    </button>
                  </div>
                )}

                <div className="pt-2 border-t border-slate-200 dark:border-white/10 space-y-1.5">
                  <div className="flex items-center justify-between text-[11px]">
                    <span className="font-semibold text-slate-600 dark:text-slate-300">
                      Acoustic Level
                    </span>
                    <span className="font-mono-num text-slate-800 dark:text-slate-200">
                      {Math.round(audioVolume * 100)}%
                    </span>
                  </div>
                  <input
                    type="range"
                    min={0.1}
                    max={1}
                    step={0.05}
                    value={audioVolume}
                    onChange={(e) => onAudioVolumeChange(parseFloat(e.target.value))}
                    aria-label="Master engine acoustic volume"
                    className="dyno-slider"
                  />
                  <div className="text-[11px] text-slate-500 dark:text-slate-400 flex items-center justify-between">
                    <span>Firing Order</span>
                    <span className="font-mono-num text-slate-700 dark:text-slate-200">
                      {acousticProfile.firingOrder}
                    </span>
                  </div>
                </div>
              </div>
            )}
          </div>

          <button
            type="button"
            onClick={onOpenProfiles}
            className="flex items-center gap-1 px-2 py-1 text-xs font-medium text-slate-700 dark:text-slate-200 hover:text-blue-600 dark:hover:text-amber-400 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <FolderOpen className="w-3.5 h-3.5" />
            Profiles
          </button>

          <div className="w-px h-4 bg-slate-200 dark:bg-white/10 shrink-0" />

          <button
            type="button"
            onClick={onToggleCollapse}
            className="flex items-center gap-1 px-2 py-1 text-xs font-medium text-slate-700 dark:text-slate-200 hover:text-blue-600 dark:hover:text-amber-400 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            title="Toggle Side Workbench Menu (H)"
          >
            {collapsed ? (
              <PanelRightOpen className="w-3.5 h-3.5" />
            ) : (
              <PanelRightClose className="w-3.5 h-3.5" />
            )}
            {collapsed ? 'Menu' : 'Hide'}
          </button>
        </div>
      </div>
    );
  }

  // ============================================================================
  // SECTION B: RIGHT-HAND DOCKED SIDE-BY-SIDE WORKBENCH MENU
  // ============================================================================
  return (
    <div className="p-4 space-y-4">
      {/* MODE 1: ENGINE BUILD + LIVE GEAR SHIFTING + SERVICE & OIL CHANGE BAY */}
      {options.workspaceMode === 'build' && (
        <div className="space-y-3.5">
          {/* OEM Powerplant Selector & Origin Filter */}
          <div className="space-y-2 pb-3 border-b border-slate-200 dark:border-white/10">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center bg-slate-100 dark:bg-[#0b0e14] border border-slate-200 dark:border-white/10 rounded min-w-0 flex-1">
                <button
                  type="button"
                  onClick={() => cycleOemEngine(-1)}
                  title="Previous OEM Engine"
                  aria-label="Previous OEM engine"
                  className="p-1.5 text-slate-600 dark:text-slate-300 hover:text-blue-600 dark:hover:text-amber-400 transition-colors cursor-pointer shrink-0"
                >
                  <ChevronLeft className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => setOemMenuOpen((prev) => !prev)}
                  className="flex items-center justify-between gap-1.5 px-2 py-1 text-xs font-semibold text-slate-900 dark:text-slate-100 hover:text-blue-600 dark:hover:text-amber-300 transition-colors min-w-0 flex-1 cursor-pointer"
                >
                  <span className="truncate">
                    {matchedOem ? `${matchedOem.brand} ${matchedOem.model}` : config.name}
                  </span>
                  <span className="flex items-center gap-1 shrink-0">
                    {config.engineCode && (
                      <span className="font-mono-num text-blue-700 dark:text-amber-400">
                        {config.engineCode}
                      </span>
                    )}
                    <ChevronDown
                      className={`w-3.5 h-3.5 text-slate-500 transition-transform ${
                        oemMenuOpen ? 'rotate-180' : ''
                      }`}
                    />
                  </span>
                </button>
                <button
                  type="button"
                  onClick={() => cycleOemEngine(1)}
                  title="Next OEM Engine"
                  aria-label="Next OEM engine"
                  className="p-1.5 text-slate-600 dark:text-slate-300 hover:text-blue-600 dark:hover:text-amber-400 transition-colors cursor-pointer shrink-0"
                >
                  <ChevronRight className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>

            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center bg-slate-100 dark:bg-[#0b0e14] p-0.5 rounded border border-slate-200 dark:border-white/10">
                {(
                  [
                    { id: 'ALL', label: 'All' },
                    { id: 'JDM', label: 'JDM' },
                    { id: 'European', label: 'Euro' },
                    { id: 'American', label: 'US' },
                  ] as const
                ).map((tab) => (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => handleSelectOriginFilter(tab.id)}
                    className={`px-2 py-0.5 text-[11px] font-medium rounded transition-colors cursor-pointer ${
                      originFilter === tab.id
                        ? tab.id === 'JDM'
                          ? 'bg-rose-600 text-white font-semibold'
                          : 'bg-blue-600 text-white dark:bg-amber-500 dark:text-slate-950 font-semibold'
                        : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
                    }`}
                  >
                    {tab.label}
                  </button>
                ))}
              </div>

              <div className="flex items-center gap-1.5">
                {isOemModified && matchedOem && (
                  <button
                    type="button"
                    onClick={() => onLoadFullConfig({ ...matchedOem.config })}
                    className="flex items-center gap-1 px-2 py-0.5 text-[11px] font-medium rounded border border-slate-300 dark:border-white/15 bg-white dark:bg-[#171c26] text-slate-700 dark:text-slate-200 hover:border-blue-500 dark:hover:border-amber-400 transition-colors cursor-pointer"
                  >
                    <RotateCcw className="w-3 h-3" />
                    Reset
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setOemMenuOpen((prev) => !prev)}
                  className="px-2 py-0.5 text-[11px] font-medium rounded border border-slate-300 dark:border-white/15 bg-slate-50 dark:bg-[#0b0e14] text-slate-700 dark:text-slate-200 hover:border-blue-500 dark:hover:border-amber-400 transition-colors cursor-pointer"
                >
                  {oemMenuOpen ? 'Hide Catalog' : `Catalog (${filteredOemCatalog.length})`}
                </button>
              </div>
            </div>

            {/* Inline Expandable OEM Catalog (stays inside the right menu so 3D engine is never blocked) */}
            {oemMenuOpen && (
              <div className="bg-slate-50 dark:bg-[#0b0e14] border border-slate-200 dark:border-white/10 rounded-md p-2 space-y-1.5 max-h-60 overflow-y-auto dock-scroll">
                {filteredOemCatalog.map((entry) => {
                  const isActive =
                    config.engineCode === entry.engineCode && config.brand === entry.brand;
                  const entryPower = formatPower(entry.factoryHp, unit);
                  const entryTorque = formatTorque(entry.factoryTorqueNm, unit);
                  return (
                    <button
                      key={entry.config.id}
                      type="button"
                      onClick={() => {
                        onLoadFullConfig({ ...entry.config });
                        setOemMenuOpen(false);
                      }}
                      className={`w-full text-left px-2.5 py-2 rounded border transition-colors cursor-pointer ${
                        isActive
                          ? 'bg-blue-50 border-blue-600 dark:bg-amber-500/14 dark:border-amber-500'
                          : 'bg-white border-slate-200 hover:border-slate-400 dark:bg-[#10131a] dark:border-white/10 dark:hover:border-white/25'
                      }`}
                    >
                      <div className="flex items-baseline justify-between gap-2">
                        <span className="text-xs font-semibold text-slate-900 dark:text-slate-100 truncate">
                          {entry.brand} {entry.model}
                        </span>
                        <span className="text-[11px] font-mono-num font-semibold text-blue-700 dark:text-amber-400 shrink-0">
                          {entry.engineCode}
                        </span>
                      </div>
                      <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5 flex items-center justify-between gap-2 font-mono-num">
                        <span>
                          {entry.origin} · {entry.years}
                        </span>
                        <span className="text-slate-700 dark:text-slate-300">
                          {entryPower.value} {entryPower.unit} / {entryTorque.value} {entryTorque.unit}
                        </span>
                      </div>
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          {/* Engine Build Sub-Tab Switcher: Hardware & Gears vs. Service & Oil Bay */}
          <div className="grid grid-cols-2 gap-1 bg-slate-100 dark:bg-[#0b0e14] p-1 rounded border border-slate-200 dark:border-white/8">
            <button
              type="button"
              onClick={() => setBuildSubTab('build')}
              className={`flex items-center justify-center gap-1.5 py-1.5 text-xs font-medium rounded transition-colors cursor-pointer ${
                buildSubTab === 'build'
                  ? 'bg-blue-600 text-white dark:bg-amber-500 dark:text-slate-950 font-semibold'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
              }`}
            >
              <Wrench className="w-3.5 h-3.5" />
              Build &amp; Gears
            </button>
            <button
              type="button"
              onClick={() => setBuildSubTab('service')}
              className={`flex items-center justify-center gap-1.5 py-1.5 text-xs font-medium rounded transition-colors cursor-pointer ${
                buildSubTab === 'service'
                  ? 'bg-blue-600 text-white dark:bg-amber-500 dark:text-slate-950 font-semibold'
                  : serviceWarning
                    ? 'text-rose-600 dark:text-rose-400 font-semibold hover:text-rose-500'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
              }`}
            >
              <Droplets className="w-3.5 h-3.5" />
              Service &amp; Oil{serviceWarning ? ` (${Math.round(maintenance.oilLifePct)}%)` : ''}
            </button>
          </div>

          {/* SUB-TAB 1: BUILD HARDWARE + LIVE BENCH GEARBOX SHIFTER */}
          {buildSubTab === 'build' && (
            <div className="space-y-4">
              {/* Interactive Bench Gearbox & Dyno Drum Shifter */}
              <div className="bg-slate-50 dark:bg-[#0c0f15] border border-slate-200 dark:border-white/10 rounded-md p-3 space-y-2.5">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-semibold text-slate-900 dark:text-slate-100">
                    Bench Gearbox Shifter
                  </span>
                  <span className="font-mono-num text-[11px] text-slate-600 dark:text-slate-400">
                    Drum{' '}
                    <strong className="text-slate-900 dark:text-slate-100">
                      {drumSpeedFmt.value} {drumSpeedFmt.unit}
                    </strong>
                  </span>
                </div>

                {/* Direct Gear Gate Buttons (N + 1..maxGear) */}
                <div
                  className="grid gap-1"
                  style={{
                    gridTemplateColumns: `repeat(${specs.gearRatios.length + 1}, minmax(0, 1fr))`,
                  }}
                >
                  <button
                    type="button"
                    onClick={() => onSetBenchGear(0)}
                    className={`py-1.5 text-xs font-mono-num font-bold rounded border transition-colors cursor-pointer ${
                      telemetry.gear === 0
                        ? 'bg-blue-600 border-blue-600 text-white dark:bg-amber-500 dark:border-amber-500 dark:text-slate-950'
                        : 'bg-white dark:bg-[#141924] border-slate-300 dark:border-white/10 text-slate-700 dark:text-slate-300 hover:border-blue-500 dark:hover:border-amber-400'
                    }`}
                  >
                    N
                  </button>
                  {specs.gearRatios.map((_, idx) => {
                    const gNum = idx + 1;
                    const active = telemetry.gear === gNum;
                    return (
                      <button
                        key={gNum}
                        type="button"
                        onClick={() => onSetBenchGear(gNum)}
                        className={`py-1.5 text-xs font-mono-num font-bold rounded border transition-colors cursor-pointer ${
                          active
                            ? 'bg-blue-600 border-blue-600 text-white dark:bg-amber-500 dark:border-amber-500 dark:text-slate-950'
                            : 'bg-white dark:bg-[#141924] border-slate-300 dark:border-white/10 text-slate-700 dark:text-slate-300 hover:border-blue-500 dark:hover:border-amber-400'
                        }`}
                      >
                        {gNum}
                      </button>
                    );
                  })}
                </div>

                {/* Tactile Downshift / Upshift Paddles + Transmission Selector */}
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={onShiftDown}
                    className="py-1.5 px-2.5 text-xs font-semibold bg-white hover:bg-slate-100 dark:bg-[#181d27] dark:hover:bg-[#232a38] border border-slate-300 dark:border-white/12 rounded text-slate-800 dark:text-slate-200 transition-colors cursor-pointer"
                  >
                    Shift Down (Q)
                  </button>
                  <button
                    type="button"
                    onClick={onShiftUp}
                    className="py-1.5 px-2.5 text-xs font-semibold bg-white hover:bg-slate-100 dark:bg-[#181d27] dark:hover:bg-[#232a38] border border-slate-300 dark:border-white/12 rounded text-slate-800 dark:text-slate-200 transition-colors cursor-pointer"
                  >
                    Shift Up (E)
                  </button>
                </div>

                <div className="flex items-center justify-between gap-2 pt-1 border-t border-slate-200 dark:border-white/8">
                  <span className="text-[11px] text-slate-500 dark:text-slate-400">
                    Transmission
                  </span>
                  <select
                    value={config.transmission}
                    onChange={(e) =>
                      onUpdateConfig({ transmission: e.target.value as TransmissionType })
                    }
                    className="px-2 py-1 text-xs bg-white dark:bg-[#141924] border border-slate-300 dark:border-white/12 rounded text-slate-900 dark:text-slate-100 focus:outline-none focus:border-blue-600 dark:focus:border-amber-500"
                  >
                    {TRANSMISSIONS.map((tr) => (
                      <option key={tr} value={tr}>
                        {tr}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              {/* Block Architecture & Aspiration */}
              <div className="space-y-3">
                <div>
                  <div className="flex items-center justify-between text-xs text-slate-600 dark:text-slate-400 mb-1.5">
                    <span>Block Architecture</span>
                    <span className="font-mono-num text-slate-900 dark:text-slate-200">
                      {specs.displacementLiters.toFixed(2)} L · {acousticLabel}
                    </span>
                  </div>
                  <div className="grid grid-cols-4 gap-1 bg-slate-100 dark:bg-[#0b0e14] p-1 rounded border border-slate-200 dark:border-white/8">
                    {LAYOUTS.map((l) => (
                      <button
                        key={l}
                        type="button"
                        onClick={() => onUpdateConfig({ layout: l })}
                        className={`py-1.5 text-xs font-semibold rounded transition-colors cursor-pointer ${
                          config.layout === l
                            ? 'bg-blue-600 text-white dark:bg-amber-500 dark:text-slate-950'
                            : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
                        }`}
                      >
                        {l}
                      </button>
                    ))}
                  </div>
                </div>

                <div>
                  <div className="text-xs text-slate-600 dark:text-slate-400 mb-1.5">
                    Aspiration System
                  </div>
                  <div className="grid grid-cols-2 gap-1 bg-slate-100 dark:bg-[#0b0e14] p-1 rounded border border-slate-200 dark:border-white/8">
                    {ASPIRATIONS.map((a) => (
                      <button
                        key={a.id}
                        type="button"
                        onClick={() =>
                          onUpdateConfig({
                            aspiration: a.id,
                            targetBoostBar:
                              a.id === 'NA'
                                ? 0
                                : config.targetBoostBar < 0.4
                                  ? 1.25
                                  : config.targetBoostBar,
                          })
                        }
                        className={`py-1.5 px-2 text-xs font-medium rounded transition-colors whitespace-nowrap cursor-pointer ${
                          config.aspiration === a.id
                            ? 'bg-blue-600 text-white dark:bg-amber-500 dark:text-slate-950 font-semibold'
                            : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
                        }`}
                      >
                        {a.label}
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              {/* Geometry Sliders */}
              <div className="space-y-2.5 pt-1 border-t border-slate-200 dark:border-white/10">
                <div>
                  <div className="flex items-center justify-between text-xs mb-1">
                    <span className="text-slate-600 dark:text-slate-400">Cylinder Bore</span>
                    <span className="font-mono-num text-slate-900 dark:text-slate-100">
                      {config.boreMm} mm
                    </span>
                  </div>
                  <input
                    type="range"
                    min={74}
                    max={104}
                    step={1}
                    value={config.boreMm}
                    onChange={(e) => onUpdateConfig({ boreMm: Number(e.target.value) })}
                    className="dyno-slider"
                  />
                </div>
                <div>
                  <div className="flex items-center justify-between text-xs mb-1">
                    <span className="text-slate-600 dark:text-slate-400">Crank Stroke</span>
                    <span className="font-mono-num text-slate-900 dark:text-slate-100">
                      {config.strokeMm} mm (B/S {specs.boreStrokeRatio.toFixed(2)})
                    </span>
                  </div>
                  <input
                    type="range"
                    min={68}
                    max={98}
                    step={1}
                    value={config.strokeMm}
                    onChange={(e) => onUpdateConfig({ strokeMm: Number(e.target.value) })}
                    className="dyno-slider"
                  />
                </div>
                <div>
                  <div className="flex items-center justify-between text-xs mb-1">
                    <span className="text-slate-600 dark:text-slate-400">Compression Ratio</span>
                    <span className="font-mono-num text-slate-900 dark:text-slate-100">
                      {config.compressionRatio.toFixed(1)} : 1
                    </span>
                  </div>
                  <input
                    type="range"
                    min={8.5}
                    max={13.5}
                    step={0.1}
                    value={config.compressionRatio}
                    onChange={(e) => onUpdateConfig({ compressionRatio: Number(e.target.value) })}
                    className="dyno-slider"
                  />
                </div>
              </div>

              {/* Valvetrain, Internals & Exhaust */}
              <div className="space-y-2.5 pt-1 border-t border-slate-200 dark:border-white/10">
                <div>
                  <div className="text-xs text-slate-600 dark:text-slate-400 mb-1">Camshaft Profile</div>
                  <div className="grid grid-cols-3 gap-1 bg-slate-100 dark:bg-[#0b0e14] p-1 rounded border border-slate-200 dark:border-white/8">
                    {CAMS.map((c) => (
                      <button
                        key={c}
                        type="button"
                        onClick={() => onUpdateConfig({ camProfile: c })}
                        className={`py-1 text-xs rounded transition-colors cursor-pointer ${
                          config.camProfile === c
                            ? 'bg-white text-slate-900 shadow-xs dark:bg-white/15 dark:text-slate-100 font-semibold'
                            : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                        }`}
                      >
                        {c}
                      </button>
                    ))}
                  </div>
                </div>

                <div>
                  <div className="text-xs text-slate-600 dark:text-slate-400 mb-1">
                    Rotating Internals
                  </div>
                  <div className="grid grid-cols-3 gap-1 bg-slate-100 dark:bg-[#0b0e14] p-1 rounded border border-slate-200 dark:border-white/8">
                    {INTERNALS.map((g) => (
                      <button
                        key={g}
                        type="button"
                        onClick={() => onUpdateConfig({ internals: g })}
                        className={`py-1 text-xs rounded transition-colors cursor-pointer ${
                          config.internals === g
                            ? 'bg-white text-slate-900 shadow-xs dark:bg-white/15 dark:text-slate-100 font-semibold'
                            : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                        }`}
                      >
                        {g}
                      </button>
                    ))}
                  </div>
                </div>

                <div>
                  <div className="text-xs text-slate-600 dark:text-slate-400 mb-1">Exhaust Header</div>
                  <div className="grid grid-cols-3 gap-1 bg-slate-100 dark:bg-[#0b0e14] p-1 rounded border border-slate-200 dark:border-white/8">
                    {EXHAUSTS.map((ex) => (
                      <button
                        key={ex.id}
                        type="button"
                        onClick={() => onUpdateConfig({ exhaust: ex.id })}
                        className={`py-1 text-xs rounded transition-colors truncate cursor-pointer ${
                          config.exhaust === ex.id
                            ? 'bg-white text-slate-900 shadow-xs dark:bg-white/15 dark:text-slate-100 font-semibold'
                            : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                        }`}
                      >
                        {ex.label}
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              {/* Valve Cover Finish & Spec Summary */}
              <div className="space-y-3 pt-1 border-t border-slate-200 dark:border-white/10">
                <div>
                  <div className="text-xs text-slate-600 dark:text-slate-400 mb-1.5">
                    Valve Cover &amp; Block Finish
                  </div>
                  <div className="flex items-center gap-1.5">
                    {FINISHES.map((f) => (
                      <button
                        key={f.id}
                        type="button"
                        onClick={() => onUpdateConfig({ blockFinish: f.id })}
                        className={`flex-1 flex flex-col items-center gap-1 py-1.5 rounded border transition-colors cursor-pointer ${
                          config.blockFinish === f.id
                            ? 'border-blue-600 bg-blue-50 dark:border-amber-500 dark:bg-white/8'
                            : 'border-slate-200 hover:border-slate-400 bg-slate-50 dark:border-white/10 dark:hover:border-white/25 dark:bg-[#0b0e14]'
                        }`}
                      >
                        <span
                          className="w-4 h-2.5 rounded-sm border border-black/15 dark:border-white/20"
                          style={{ backgroundColor: f.swatch }}
                        />
                        <span className="text-[10px] text-slate-700 dark:text-slate-300">{f.label}</span>
                      </button>
                    ))}
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-2.5 pt-2 border-t border-slate-200 dark:border-white/10 text-xs">
                  <div>
                    <div className="text-slate-500 text-[11px]">Est. Peak Power</div>
                    <div className="font-mono-num text-sm font-semibold text-amber-600 dark:text-amber-400">
                      {peakPowerFmt.value} {peakPowerFmt.unit}
                    </div>
                  </div>
                  <div>
                    <div className="text-slate-500 text-[11px]">Peak Torque / BMEP</div>
                    <div className="font-mono-num text-sm font-semibold text-cyan-700 dark:text-cyan-400">
                      {peakTorqueFmt.value} {peakTorqueFmt.unit}
                    </div>
                  </div>
                  <div>
                    <div className="text-slate-500 text-[11px]">Safe Redline</div>
                    <div className="font-mono-num text-slate-800 dark:text-slate-200">
                      {specs.safeRedlineRpm} RPM
                    </div>
                  </div>
                  <div>
                    <div className="text-slate-500 text-[11px]">Dry Mass</div>
                    <div className="font-mono-num text-slate-800 dark:text-slate-200">
                      {engWeightFmt.value} {engWeightFmt.unit}
                    </div>
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* SUB-TAB 2: MAINTENANCE & FLUID SERVICE BAY (OIL CHANGE, COOLANT, PLUGS, FILTER) */}
          {buildSubTab === 'service' && (
            <div className="space-y-3">
              {/* Service Bay Status & Quick Actions */}
              <div className="bg-slate-50 dark:bg-[#0c0f15] border border-slate-200 dark:border-white/10 rounded-md p-3 space-y-2">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-semibold text-slate-900 dark:text-slate-100">
                    Maintenance &amp; Fluid Service Bay
                  </span>
                  <span className="font-mono-num text-[11px] text-slate-500 dark:text-slate-400">
                    {maintenance.odometerKm.toLocaleString()} km
                  </span>
                </div>
                <div className="text-[11px] text-slate-600 dark:text-slate-400 leading-snug">
                  {maintenance.lastServiceNote}
                </div>
                <div className="grid grid-cols-2 gap-2 pt-1">
                  <button
                    type="button"
                    onClick={onFullService}
                    className="py-1.5 px-2.5 text-xs font-semibold bg-emerald-600 hover:bg-emerald-500 dark:bg-emerald-500 dark:hover:bg-emerald-400 text-white dark:text-slate-950 rounded transition-colors cursor-pointer"
                  >
                    Full Major Service
                  </button>
                  <button
                    type="button"
                    onClick={onSimulateWear}
                    className="py-1.5 px-2.5 text-xs font-medium bg-white hover:bg-slate-100 dark:bg-[#181d27] dark:hover:bg-[#232a38] border border-slate-300 dark:border-white/12 text-slate-700 dark:text-slate-200 rounded transition-colors cursor-pointer"
                  >
                    Simulate Track Wear
                  </button>
                </div>
              </div>

              {/* 1. Engine Oil & Filter Change */}
              <div className="bg-slate-50 dark:bg-[#0c0f15] border border-slate-200 dark:border-white/10 rounded-md p-3 space-y-2">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-semibold text-slate-900 dark:text-slate-100 flex items-center gap-1.5">
                    <Droplets className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400" />
                    Engine Oil &amp; Filter
                  </span>
                  <span
                    className={`font-mono-num font-semibold ${
                      maintenance.oilLifePct < 28
                        ? 'text-rose-600 dark:text-rose-400'
                        : 'text-slate-900 dark:text-slate-100'
                    }`}
                  >
                    {Math.round(maintenance.oilLifePct)}% Life
                  </span>
                </div>
                <div className="w-full h-1.5 bg-slate-200 dark:bg-white/10 rounded overflow-hidden">
                  <div
                    className={`h-full transition-all ${lifeBarColor(maintenance.oilLifePct)}`}
                    style={{ width: `${Math.max(2, maintenance.oilLifePct)}%` }}
                  />
                </div>
                <div className="flex items-center justify-between text-[11px] font-mono-num text-slate-500 dark:text-slate-400">
                  <span>
                    Pressure: {oilPFmt.value} {oilPFmt.unit}
                  </span>
                  <span>
                    Temp: {oilTFmt.value} {oilTFmt.unit}
                  </span>
                </div>
                <div className="grid grid-cols-4 gap-1 bg-slate-100 dark:bg-[#0b0e14] p-1 rounded border border-slate-200 dark:border-white/8">
                  {OIL_GRADES.map((g) => (
                    <button
                      key={g.id}
                      type="button"
                      onClick={() => setSelectedOilGrade(g.id)}
                      className={`py-1 text-[11px] font-mono-num rounded transition-colors cursor-pointer ${
                        selectedOilGrade === g.id
                          ? 'bg-white text-slate-900 shadow-xs dark:bg-white/15 dark:text-white font-semibold'
                          : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
                      }`}
                    >
                      {g.id}
                    </button>
                  ))}
                </div>
                <button
                  type="button"
                  onClick={() => onOilChange(selectedOilGrade)}
                  className="w-full py-1.5 text-xs font-semibold bg-blue-600 hover:bg-blue-500 dark:bg-amber-500 dark:hover:bg-amber-400 text-white dark:text-slate-950 rounded transition-colors cursor-pointer"
                >
                  Change Oil &amp; Filter ({selectedOilGrade})
                </button>
              </div>

              {/* 2. Cooling System Flush & Bleed */}
              <div className="bg-slate-50 dark:bg-[#0c0f15] border border-slate-200 dark:border-white/10 rounded-md p-3 space-y-2">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-semibold text-slate-900 dark:text-slate-100 flex items-center gap-1.5">
                    <Thermometer className="w-3.5 h-3.5 text-cyan-600 dark:text-cyan-400" />
                    Cooling System
                  </span>
                  <span className="font-mono-num font-semibold text-slate-900 dark:text-slate-100">
                    {Math.round(maintenance.coolantLifePct)}% · {coolTFmt.value} {coolTFmt.unit}
                  </span>
                </div>
                <div className="w-full h-1.5 bg-slate-200 dark:bg-white/10 rounded overflow-hidden">
                  <div
                    className={`h-full transition-all ${lifeBarColor(maintenance.coolantLifePct)}`}
                    style={{ width: `${Math.max(2, maintenance.coolantLifePct)}%` }}
                  />
                </div>
                <div className="flex items-center gap-2">
                  <div className="flex-1 grid grid-cols-2 gap-1 bg-slate-100 dark:bg-[#0b0e14] p-0.5 rounded border border-slate-200 dark:border-white/8">
                    {COOLANT_TYPES.map((ct) => (
                      <button
                        key={ct}
                        type="button"
                        onClick={() => setSelectedCoolant(ct)}
                        className={`py-1 text-[11px] rounded transition-colors cursor-pointer ${
                          selectedCoolant === ct
                            ? 'bg-white text-slate-900 shadow-xs dark:bg-white/15 dark:text-white font-semibold'
                            : 'text-slate-600 dark:text-slate-400'
                        }`}
                      >
                        {ct}
                      </button>
                    ))}
                  </div>
                  <button
                    type="button"
                    onClick={() => onCoolantFlush(selectedCoolant)}
                    className="px-3 py-1.5 text-xs font-semibold bg-white hover:bg-slate-100 dark:bg-[#181d27] dark:hover:bg-[#232a38] border border-slate-300 dark:border-white/12 text-slate-800 dark:text-slate-100 rounded transition-colors shrink-0 cursor-pointer"
                  >
                    Flush
                  </button>
                </div>
              </div>

              {/* 3. Spark Plugs & Ignition Gap */}
              <div className="bg-slate-50 dark:bg-[#0c0f15] border border-slate-200 dark:border-white/10 rounded-md p-3 space-y-2">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-semibold text-slate-900 dark:text-slate-100 flex items-center gap-1.5">
                    <Flame className="w-3.5 h-3.5 text-rose-600 dark:text-rose-400" />
                    Spark Plugs &amp; Gap
                  </span>
                  <span className="font-mono-num font-semibold text-slate-900 dark:text-slate-100">
                    {Math.round(maintenance.sparkPlugLifePct)}% · {telemetry.ignitionCoilKv.toFixed(1)} kV
                  </span>
                </div>
                <div className="w-full h-1.5 bg-slate-200 dark:bg-white/10 rounded overflow-hidden">
                  <div
                    className={`h-full transition-all ${lifeBarColor(maintenance.sparkPlugLifePct)}`}
                    style={{ width: `${Math.max(2, maintenance.sparkPlugLifePct)}%` }}
                  />
                </div>
                <div className="flex items-center gap-2">
                  <div className="flex-1 grid grid-cols-2 gap-1 bg-slate-100 dark:bg-[#0b0e14] p-0.5 rounded border border-slate-200 dark:border-white/8">
                    {SPARK_PLUG_TYPES.map((sp) => (
                      <button
                        key={sp}
                        type="button"
                        onClick={() => setSelectedPlugs(sp)}
                        className={`py-1 text-[11px] rounded transition-colors cursor-pointer ${
                          selectedPlugs === sp
                            ? 'bg-white text-slate-900 shadow-xs dark:bg-white/15 dark:text-white font-semibold'
                            : 'text-slate-600 dark:text-slate-400'
                        }`}
                      >
                        {sp}
                      </button>
                    ))}
                  </div>
                  <button
                    type="button"
                    onClick={() => onSparkPlugService(selectedPlugs)}
                    className="px-3 py-1.5 text-xs font-semibold bg-white hover:bg-slate-100 dark:bg-[#181d27] dark:hover:bg-[#232a38] border border-slate-300 dark:border-white/12 text-slate-800 dark:text-slate-100 rounded transition-colors shrink-0 cursor-pointer"
                  >
                    Replace
                  </button>
                </div>
              </div>

              {/* 4. Intake Air Filter */}
              <div className="bg-slate-50 dark:bg-[#0c0f15] border border-slate-200 dark:border-white/10 rounded-md p-3 space-y-2">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-semibold text-slate-900 dark:text-slate-100 flex items-center gap-1.5">
                    <Wind className="w-3.5 h-3.5 text-sky-600 dark:text-sky-400" />
                    Intake Air Filter
                  </span>
                  <span className="font-mono-num font-semibold text-slate-900 dark:text-slate-100">
                    {Math.round(maintenance.airFilterLifePct)}% · MAF {telemetry.airMassFlowGs.toFixed(1)} g/s
                  </span>
                </div>
                <div className="w-full h-1.5 bg-slate-200 dark:bg-white/10 rounded overflow-hidden">
                  <div
                    className={`h-full transition-all ${lifeBarColor(maintenance.airFilterLifePct)}`}
                    style={{ width: `${Math.max(2, maintenance.airFilterLifePct)}%` }}
                  />
                </div>
                <div className="flex items-center gap-2">
                  <div className="flex-1 grid grid-cols-2 gap-1 bg-slate-100 dark:bg-[#0b0e14] p-0.5 rounded border border-slate-200 dark:border-white/8">
                    {AIR_FILTER_TYPES.map((af) => (
                      <button
                        key={af}
                        type="button"
                        onClick={() => setSelectedFilter(af)}
                        className={`py-1 text-[11px] rounded transition-colors cursor-pointer ${
                          selectedFilter === af
                            ? 'bg-white text-slate-900 shadow-xs dark:bg-white/15 dark:text-white font-semibold'
                            : 'text-slate-600 dark:text-slate-400'
                        }`}
                      >
                        {af}
                      </button>
                    ))}
                  </div>
                  <button
                    type="button"
                    onClick={() => onAirFilterService(selectedFilter)}
                    className="px-3 py-1.5 text-xs font-semibold bg-white hover:bg-slate-100 dark:bg-[#181d27] dark:hover:bg-[#232a38] border border-slate-300 dark:border-white/12 text-slate-800 dark:text-slate-100 rounded transition-colors shrink-0 cursor-pointer"
                  >
                    Service
                  </button>
                </div>
              </div>
            </div>
          )}
        </div>
      )}

      {/* MODE 2: DISASSEMBLY, ASE LABS & DIAGNOSTICS */}
      {options.workspaceMode === 'diagnostics' && (
        <DiagnosticsPanel
          removedParts={removedParts}
          activeFaults={activeFaults}
          selectedPart={selectedPart}
          telemetry={telemetry}
          crankTestActive={crankTestActive}
          unitSystem={unit}
          activeLabCaseId={activeLabCaseId}
          blindExamMode={blindExamMode}
          examSolved={examSolved}
          onSelectPart={onSelectPart}
          onTogglePartRemoved={onTogglePartRemoved}
          onStripTopEnd={onStripTopEnd}
          onReassembleAll={onReassembleAll}
          onToggleFault={onToggleFault}
          onRepairPart={onRepairPart}
          onInjectRandomFault={onInjectRandomFault}
          onStartBlindExam={onStartBlindExam}
          onStartLabCase={onStartLabCase}
          onClearAllFaults={onClearAllFaults}
          onCrankTestChange={onCrankTestChange}
        />
      )}

      {/* MODE 3: DYNO BENCH & ECU CALIBRATION */}
      {options.workspaceMode === 'dyno' && (
        <div className="space-y-4">
          <div>
            <DynoChart
              curve={dynoCurve}
              baselineCurve={baselineCurve}
              livePullPoints={livePullPoints}
              isPulling={isPulling}
              liveRpm={telemetry.rpm}
              unitSystem={unit}
              height={200}
            />
            <div className="flex flex-wrap items-center justify-between gap-2 mt-2 text-xs">
              <div className="font-mono-num text-slate-700 dark:text-slate-300 flex flex-wrap items-center gap-2">
                <span>
                  <strong className="text-amber-600 dark:text-amber-400">
                    {peakPowerFmt.value} {peakPowerFmt.unit}
                  </strong>{' '}
                  @ {specs.peakHpRpm}
                </span>
                <span className="text-slate-400 dark:text-slate-600">/</span>
                <span>
                  <strong className="text-cyan-700 dark:text-cyan-400">
                    {peakTorqueFmt.value} {peakTorqueFmt.unit}
                  </strong>{' '}
                  @ {specs.peakTorqueRpm}
                </span>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={onSetBaseline}
                  className="px-2.5 py-1 text-xs text-slate-700 dark:text-slate-200 bg-slate-100 hover:bg-slate-200 dark:bg-[#1a202c] dark:hover:bg-[#242c3d] border border-slate-300 dark:border-white/10 rounded transition-colors whitespace-nowrap cursor-pointer"
                >
                  Save Baseline
                </button>
                {baselineCurve && (
                  <button
                    type="button"
                    onClick={onClearBaseline}
                    className="px-2 py-1 text-xs text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100 transition-colors cursor-pointer"
                  >
                    Clear
                  </button>
                )}
              </div>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-x-4 gap-y-3 pt-2 border-t border-slate-200 dark:border-white/10">
            <div className={config.aspiration === 'NA' ? 'opacity-45' : ''}>
              <div className="flex items-center justify-between text-xs mb-1">
                <span className="text-slate-600 dark:text-slate-400">Boost Target</span>
                <span className="font-mono-num text-cyan-700 dark:text-cyan-400">
                  {config.aspiration === 'NA'
                    ? 'N/A'
                    : `${targetBoostFmt.value} ${targetBoostFmt.unit}`}
                </span>
              </div>
              <input
                type="range"
                min={0.3}
                max={2.4}
                step={0.05}
                disabled={config.aspiration === 'NA'}
                value={config.aspiration === 'NA' ? 0.3 : config.targetBoostBar}
                onChange={(e) => onUpdateConfig({ targetBoostBar: Number(e.target.value) })}
                className="dyno-slider"
              />
            </div>

            <div>
              <div className="flex items-center justify-between text-xs mb-1">
                <span className="text-slate-600 dark:text-slate-400">Target AFR</span>
                <span className="font-mono-num text-slate-900 dark:text-slate-100">
                  {config.targetAfr.toFixed(1)} : 1
                </span>
              </div>
              <input
                type="range"
                min={11.2}
                max={15.2}
                step={0.1}
                value={config.targetAfr}
                onChange={(e) => onUpdateConfig({ targetAfr: Number(e.target.value) })}
                className="dyno-slider"
              />
            </div>

            <div>
              <div className="flex items-center justify-between text-xs mb-1">
                <span className="text-slate-600 dark:text-slate-400">Ignition Advance</span>
                <span className="font-mono-num text-slate-900 dark:text-slate-100">
                  {config.ignitionAdvanceDeg >= 0 ? '+' : ''}
                  {config.ignitionAdvanceDeg.toFixed(1)}°
                </span>
              </div>
              <input
                type="range"
                min={-6}
                max={12}
                step={0.5}
                value={config.ignitionAdvanceDeg}
                onChange={(e) => onUpdateConfig({ ignitionAdvanceDeg: Number(e.target.value) })}
                className="dyno-slider"
              />
            </div>

            <div>
              <div className="flex items-center justify-between text-xs mb-1">
                <span className="text-slate-600 dark:text-slate-400">Rev Limiter</span>
                <span
                  className={`font-mono-num ${
                    config.revLimiterRpm > specs.safeRedlineRpm
                      ? 'text-rose-600 dark:text-rose-400 font-semibold'
                      : 'text-slate-900 dark:text-slate-100'
                  }`}
                >
                  {config.revLimiterRpm} RPM
                </span>
              </div>
              <input
                type="range"
                min={5500}
                max={10500}
                step={100}
                value={config.revLimiterRpm}
                onChange={(e) => onUpdateConfig({ revLimiterRpm: Number(e.target.value) })}
                className="dyno-slider"
              />
            </div>

            <div>
              <div className="flex items-center justify-between text-xs mb-1">
                <span className="text-slate-600 dark:text-slate-400">Final Drive</span>
                <span className="font-mono-num text-slate-900 dark:text-slate-100">
                  {config.finalDrive.toFixed(2)} : 1
                </span>
              </div>
              <input
                type="range"
                min={2.9}
                max={4.7}
                step={0.05}
                value={config.finalDrive}
                onChange={(e) => onUpdateConfig({ finalDrive: Number(e.target.value) })}
                className="dyno-slider"
              />
            </div>

            <div>
              <div className="text-xs text-slate-600 dark:text-slate-400 mb-1">Transmission</div>
              <select
                value={config.transmission}
                onChange={(e) =>
                  onUpdateConfig({ transmission: e.target.value as TransmissionType })
                }
                className="w-full px-2 py-1 text-xs bg-slate-50 dark:bg-[#0b0e14] border border-slate-300 dark:border-white/12 rounded text-slate-900 dark:text-slate-100 focus:outline-none focus:border-blue-600 dark:focus:border-amber-500"
              >
                {TRANSMISSIONS.map((tr) => (
                  <option key={tr} value={tr}>
                    {tr}
                  </option>
                ))}
              </select>
            </div>

            <div className="col-span-2 flex items-center justify-between pt-2 border-t border-slate-200 dark:border-white/10 text-xs">
              <div className="flex items-center gap-2">
                <span className="text-slate-600 dark:text-slate-400">Chassis</span>
                <select
                  value={config.chassis}
                  onChange={(e) =>
                    onUpdateConfig({ chassis: e.target.value as ChassisPreset })
                  }
                  className="px-2 py-1 text-xs bg-slate-50 dark:bg-[#0b0e14] border border-slate-300 dark:border-white/12 rounded text-slate-900 dark:text-slate-100 focus:outline-none focus:border-blue-600 dark:focus:border-amber-500"
                >
                  {CHASSIS_LIST.map((ch) => (
                    <option key={ch} value={ch}>
                      {ch}
                    </option>
                  ))}
                </select>
              </div>
              <div
                className={`font-mono-num ${
                  specs.knockRiskScore > 58
                    ? 'text-rose-600 dark:text-rose-400 font-semibold'
                    : 'text-emerald-700 dark:text-emerald-400'
                }`}
              >
                Knock: {specs.knockRiskScore}% ({specs.knockRiskScore > 58 ? 'Retard' : 'Safe'})
              </div>
            </div>
          </div>
        </div>
      )}

      {/* MODE 4: LAB ANALYSIS (P-V DIAGRAM, LIVE EQUATIONS, VALVE TIMING, STUDENT LABS) */}
      {options.workspaceMode === 'telemetry' && (
        <div className="space-y-3">
          <div className="space-y-2 pb-2.5 border-b border-slate-200 dark:border-white/10">
            <div className="grid grid-cols-2 gap-1 bg-slate-100 dark:bg-[#0b0e14] p-1 rounded border border-slate-200 dark:border-white/8">
              {(
                [
                  { id: 'scope', label: 'P-V & Scope' },
                  { id: 'equations', label: 'Live Equations' },
                  { id: 'valvetiming', label: '720° Valve Timing' },
                  { id: 'challenges', label: 'Lab Goals & Quiz' },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setLabSubTab(tab.id)}
                  className={`px-2 py-1 text-xs rounded transition-colors whitespace-nowrap cursor-pointer ${
                    labSubTab === tab.id
                      ? 'bg-blue-600 text-white dark:bg-amber-500 dark:text-slate-950 font-semibold'
                      : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>

            <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] font-mono-num text-slate-600 dark:text-slate-400">
              <span>
                Specific: <strong className="text-slate-900 dark:text-slate-100">{specs.specificHpPerLiter} HP/L</strong>
              </span>
              <span>
                Piston Spd:{' '}
                <strong className={specs.meanPistonSpeedAtRedlineMs > 25 ? 'text-amber-600 dark:text-amber-400' : 'text-slate-900 dark:text-slate-100'}>
                  {pistonSpeedFmt.value} {pistonSpeedFmt.unit}
                </strong>
              </span>
              <span>
                Curb: <strong className="text-slate-900 dark:text-slate-100">{chassisWeightFmt.value} {chassisWeightFmt.unit}</strong>
              </span>
            </div>
          </div>

          {labSubTab === 'scope' && (
            <TelemetryScope
              config={config}
              specs={specs}
              history={telemetryHistory}
              latest={telemetry}
              activeFaults={activeFaults}
              unitSystem={unit}
              onExportCsv={onExportCsv}
              onExportLabReport={onExportLabReport}
            />
          )}

          {labSubTab === 'equations' && (
            <LiveEquationsPanel config={config} specs={specs} telemetry={telemetry} />
          )}

          {labSubTab === 'valvetiming' && (
            <ValveTimingDiagram
              config={config}
              telemetry={telemetry}
              onJumpCrankDeg={(deg) =>
                onUpdateOptions({
                  crankPaused: true,
                  manualCrankDeg: deg,
                  cutawayOpacity: Math.min(options.cutawayOpacity, 0.36),
                })
              }
            />
          )}

          {labSubTab === 'challenges' && (
            <StudentChallengesPanel
              config={config}
              specs={specs}
              examSolved={examSolved}
            />
          )}
        </div>
      )}

      {/* MODE 5: 3D TRACK TEST */}
      {options.workspaceMode === 'track' && (
        <div className="space-y-3.5">
          <div className="space-y-1.5">
            <div className="text-xs font-semibold text-slate-800 dark:text-slate-200">
              Select Test Venue
            </div>
            <div className="grid grid-cols-1 gap-1.5">
              {TRACKS.map((tr) => (
                <button
                  key={tr.id}
                  type="button"
                  onClick={() => onUpdateOptions({ trackId: tr.id })}
                  className={`flex items-center justify-between px-3 py-2.5 rounded border transition-colors cursor-pointer ${
                    options.trackId === tr.id
                      ? 'bg-blue-50 border-blue-600 text-slate-900 dark:bg-amber-500/15 dark:border-amber-500 dark:text-slate-100'
                      : 'bg-slate-50 border-slate-200 text-slate-700 hover:border-slate-400 dark:bg-[#0c0f15] dark:border-white/10 dark:text-slate-300 dark:hover:border-white/25'
                  }`}
                >
                  <span className="text-xs font-semibold">{tr.label}</span>
                  <span className="text-[11px] text-slate-500 dark:text-slate-400">{tr.detail}</span>
                </button>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3 bg-slate-50 dark:bg-[#0c0f15] border border-slate-200 dark:border-white/10 rounded p-3 text-xs">
            <div>
              <div className="text-slate-500 text-[11px]">0–60 mph</div>
              <div className="font-mono-num text-base font-semibold text-amber-600 dark:text-amber-400 mt-0.5">
                {telemetry.zeroToSixtyS !== null ? `${telemetry.zeroToSixtyS.toFixed(2)}s` : '—'}
              </div>
            </div>
            <div>
              <div className="text-slate-500 text-[11px]">1/4 Mile</div>
              <div className="font-mono-num text-base font-semibold text-slate-900 dark:text-slate-100 mt-0.5">
                {telemetry.quarterMileTimeS !== null
                  ? `${telemetry.quarterMileTimeS.toFixed(2)}s`
                  : '—'}
              </div>
            </div>
            <div>
              <div className="text-slate-500 text-[11px]">Top Speed</div>
              <div className="font-mono-num text-base font-semibold text-cyan-700 dark:text-cyan-400 mt-0.5">
                {topSpeedFmt.value}{' '}
                <span className="text-[10px] text-slate-500">{topSpeedFmt.unit}</span>
              </div>
            </div>
            <div>
              <div className="text-slate-500 text-[11px]">
                {options.trackId === 'apex_circuit' ? 'Lap Time' : 'Distance'}
              </div>
              <div className="font-mono-num text-base text-slate-900 dark:text-slate-100 mt-0.5">
                {options.trackId === 'apex_circuit'
                  ? `${telemetry.currentLapTimeS.toFixed(1)}s`
                  : `${Math.round(telemetry.trackDistanceM)} m`}
              </div>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={onShiftDown}
              className="py-2 text-xs font-semibold bg-slate-100 hover:bg-slate-200 dark:bg-[#181d27] dark:hover:bg-[#232a38] border border-slate-300 dark:border-white/12 rounded text-slate-800 dark:text-slate-200 transition-colors cursor-pointer"
            >
              Shift − (Q)
            </button>
            <button
              type="button"
              onClick={onShiftUp}
              className="py-2 text-xs font-semibold bg-slate-100 hover:bg-slate-200 dark:bg-[#181d27] dark:hover:bg-[#232a38] border border-slate-300 dark:border-white/12 rounded text-slate-800 dark:text-slate-200 transition-colors cursor-pointer"
            >
              Shift + (E)
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
