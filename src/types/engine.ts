export type EngineLayout = 'I4' | 'I6' | 'V6' | 'V8';

export type AspirationType = 'NA' | 'Turbo' | 'TwinTurbo' | 'Supercharger';

export type CamProfile = 'Street' | 'Sport' | 'Race';

export type InternalsGrade = 'Cast' | 'Forged' | 'Titanium';

export type ExhaustType = 'CastManifold' | 'Tubular421' | 'TitaniumEqual';

export type BlockFinish = 'Aluminum' | 'Crimson' | 'Gunmetal' | 'Gold' | 'Carbon';

export type TransmissionType = '6-Speed Sequential' | '7-Speed DCT' | '5-Speed Drag';

export type ChassisPreset = 'Track Lightweight' | 'GT Coupe' | 'Street Muscle';

export type WorkspaceMode = 'build' | 'diagnostics' | 'dyno' | 'track' | 'telemetry';

export type TrackId = 'drag_strip' | 'apex_circuit' | 'salt_flats';

export type CameraPreset = 'threeQuarter' | 'front' | 'top' | 'exhaust' | 'chase' | 'hood';

export type UnitSystem = 'SI' | 'Imperial';

export type LabTheme = 'dark' | 'light';

export type OilGrade = '0W-20' | '5W-30' | '5W-40' | '10W-60';
export type CoolantType = 'OEM 50/50' | 'Water Wetter';
export type SparkPlugType = 'OEM Platinum' | 'Iridium Cold';
export type AirFilterType = 'OEM Paper' | 'High-Flow Cone';

export interface MaintenanceState {
  oilLifePct: number; // 0 - 100
  oilGrade: OilGrade;
  coolantLifePct: number; // 0 - 100
  coolantType: CoolantType;
  sparkPlugLifePct: number; // 0 - 100
  sparkPlugType: SparkPlugType;
  airFilterLifePct: number; // 0 - 100
  airFilterType: AirFilterType;
  odometerKm: number;
  lastServiceNote: string;
}

export type FourStrokePhase = 'Intake' | 'Compression' | 'Combustion' | 'Exhaust';

export type EnginePartId =
  | 'valveCovers'
  | 'ignitionCoils'
  | 'intakeSystem'
  | 'alternator'
  | 'ecuSensors'
  | 'cylinderHeads'
  | 'exhaustHeaders'
  | 'oilPan'
  | 'flywheel'
  | 'pistonsRods';

export type EngineFaultId =
  | 'coil_misfire'
  | 'alternator_diode'
  | 'maf_sensor'
  | 'crank_sensor'
  | 'worn_rings'
  | 'head_gasket'
  | 'boost_leak'
  | 'oil_starvation'
  | 'rod_knock';

export interface FaultDefinition {
  id: EngineFaultId;
  category: 'Electrical' | 'Mechanical';
  code: string; // OBD-II DTC code e.g. P0302
  title: string;
  affectedPart: EnginePartId;
  symptomSummary: string;
  testMetricLabel: string;
  normalReading: string;
  faultReading: string;
}

export interface PartMetadata {
  id: EnginePartId;
  name: string;
  system: 'Mechanical' | 'Electrical' | 'Air / Fuel' | 'Lubrication';
  description: string;
  removalOrder: number;
  missingEffect: string;
  probeLabel: string;
  normalSpec: string;
}

export type EngineOrigin = 'JDM' | 'European' | 'American';

export interface OemEngineEntry {
  brand: string;
  model: string;
  years: string;
  engineCode: string;
  origin: EngineOrigin;
  factoryHp: number;
  factoryTorqueNm: number;
  notes: string;
  config: EngineConfig;
}

export interface DiagnosticLabCase {
  id: string;
  code: string;
  title: string;
  engineCode: string;
  objective: string;
  procedure: string;
  faults: EngineFaultId[];
  focusPart: EnginePartId;
  targetCutaway: number;
}

export interface PvCyclePoint {
  thetaDeg: number; // 0 - 720 CA deg
  volumeRatio: number; // V / V_tdc (1 to CR)
  volumeCc: number;
  pressureBar: number;
  motoringBar: number;
  phase: FourStrokePhase;
}

export interface PartCalloutScreenPos {
  partId: EnginePartId;
  x: number;
  y: number;
  visible: boolean;
}

export interface EngineConfig {
  id: string;
  name: string;
  brand?: string;
  vehicleModel?: string;
  engineCode?: string;
  layout: EngineLayout;
  boreMm: number; // 74 - 104 mm
  strokeMm: number; // 68 - 98 mm
  compressionRatio: number; // 8.5 - 13.5
  aspiration: AspirationType;
  targetBoostBar: number; // 0.3 - 2.4 bar (only used when forced induction)
  camProfile: CamProfile;
  internals: InternalsGrade;
  exhaust: ExhaustType;
  blockFinish: BlockFinish;
  // ECU Tuning
  targetAfr: number; // 11.2 - 15.2
  ignitionAdvanceDeg: number; // -6 to +12 offset from base map
  revLimiterRpm: number; // 5500 - 10500
  // Drivetrain & Vehicle
  transmission: TransmissionType;
  finalDrive: number; // 2.9 - 4.7
  chassis: ChassisPreset;
}

export interface ComputedEngineSpecs {
  cylinders: number;
  displacementCc: number;
  displacementLiters: number;
  safeRedlineRpm: number;
  peakHp: number;
  peakHpRpm: number;
  peakTorqueNm: number;
  peakTorqueRpm: number;
  peakBoostPsi: number;
  peakBmepBar: number;
  specificHpPerLiter: number;
  specificTorqueNmPerLiter: number;
  idealOttoEffPct: number;
  boreStrokeRatio: number;
  saeCorrectionFactor: number;
  engineWeightKg: number;
  chassisWeightKg: number;
  powerToWeightHpPerTon: number;
  meanPistonSpeedAtRedlineMs: number;
  knockRiskScore: number; // 0 - 100
  thermalEfficiencyPct: number;
  gearRatios: number[];
}

export interface DynoDataPoint {
  rpm: number;
  hp: number;
  torqueNm: number;
  boostPsi: number;
  afr: number;
  egtC: number;
  volumetricEfficiency: number;
}

export interface ActiveDtcEntry {
  code: string;
  title: string;
  category: 'Electrical' | 'Mechanical';
  severity: 'Warning' | 'Critical';
  sourcePart: EnginePartId;
}

export interface LiveTelemetryFrame {
  timestamp: number;
  rpm: number;
  throttle: number; // 0 - 1
  load: number; // 0 - 1
  hp: number;
  torqueNm: number;
  boostPsi: number;
  turboRpm: number;
  afr: number;
  egtC: number; // Exhaust gas temp °C
  oilTempC: number;
  coolantTempC: number;
  oilPressureBar: number;
  cylinderPressureBar: number;
  volumetricEfficiency: number;
  knockDetected: boolean;
  revLimiterActive: boolean;
  // Engineering thermodynamic telemetry
  bmepBar: number; // Brake Mean Effective Pressure (bar)
  imepBar: number; // Indicated Mean Effective Pressure (bar)
  bsfcGKwh: number; // Brake Specific Fuel Consumption (g/kWh)
  airMassFlowGs: number; // Intake air mass flow (g/s)
  crankAngleDeg: number; // 0 - 720 CA degrees (4-stroke cycle)
  strokePhase: FourStrokePhase;
  // Electrical & Diagnostic telemetry
  batteryVolts: number; // 11.2 - 14.4 V
  ignitionCoilKv: number; // 0 - 38 kV
  compressionPsi: number; // 0 - 210 PSI avg
  engineRunning: boolean;
  misfireCylinder: number | null; // 0-based index of misfiring cylinder
  rodKnockActive: boolean;
  activeDtcs: ActiveDtcEntry[];
  // Vehicle / Track telemetry
  speedKmh: number;
  gear: number; // 0 = N, 1..7
  lateralG: number;
  longitudinalG: number;
  trackDistanceM: number;
  lapNumber: number;
  currentLapTimeS: number;
  bestLapTimeS: number | null;
  zeroToSixtyS: number | null;
  quarterMileTimeS: number | null;
  quarterMileTrapKmh: number | null;
  topSpeedKmh: number;
  wheelSlip: number; // 0 - 1
  backfireIntensity: number; // 0 - 1
}

export interface TuningProfileFile {
  schemaVersion: string;
  exportedAt: string;
  config: EngineConfig;
  specs: ComputedEngineSpecs;
  dynoCurve: DynoDataPoint[];
}

export type RenderShadingMode = 'solid' | 'cutaway' | 'xray';

export type DynoCorrectionStandard = 'SAE_J1349' | 'DIN_70020' | 'UNCORRECTED';

export type DynoBackdropStyle = 'dyno_cell' | 'jdm_garage' | 'studio_clean';

export interface ViewportOptions {
  cutawayOpacity: number; // 0.15 - 1.0 (1.0 = solid block, lower = cutaway X-ray)
  renderShading: RenderShadingMode;
  explodedAmount: number; // 0 - 1
  slowMotion: number; // 0.08 - 1.0 (time scale for visual mechanical inspection)
  cameraPreset: CameraPreset;
  autoDriver: boolean;
  trackId: TrackId;
  workspaceMode: WorkspaceMode;
  unitSystem: UnitSystem;
  correctionStandard: DynoCorrectionStandard;
  labTheme: LabTheme;
  backdropStyle: DynoBackdropStyle;
  showCallouts: boolean;
  crankPaused: boolean;
  manualCrankDeg: number;
  ignitionOn: boolean;
}

export interface DiagnosticState {
  removedParts: EnginePartId[];
  activeFaults: EngineFaultId[];
  selectedPart: EnginePartId | null;
  hoveredPart: EnginePartId | null;
  crankTestActive: boolean;
}
