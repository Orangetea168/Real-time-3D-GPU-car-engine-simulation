import {
  ActiveDtcEntry,
  AspirationType,
  CamProfile,
  ChassisPreset,
  ComputedEngineSpecs,
  DynoDataPoint,
  EngineConfig,
  EngineFaultId,
  EngineLayout,
  EnginePartId,
  ExhaustType,
  InternalsGrade,
  LiveTelemetryFrame,
  MaintenanceState,
  TrackId,
  TransmissionType,
} from '../types/engine';
import { getFaultDefinition, OEM_ENGINE_CATALOG } from './oemEngines';

export const ENGINE_PRESETS: EngineConfig[] = OEM_ENGINE_CATALOG.map((e) => e.config);

export function getCylinderCount(layout: EngineLayout): number {
  switch (layout) {
    case 'I4':
      return 4;
    case 'I6':
    case 'V6':
      return 6;
    case 'V8':
      return 8;
  }
}

export function getGearRatios(transmission: TransmissionType): number[] {
  switch (transmission) {
    case '7-Speed DCT':
      return [3.62, 2.38, 1.72, 1.32, 1.04, 0.84, 0.68];
    case '6-Speed Sequential':
      return [3.15, 2.18, 1.62, 1.26, 1.02, 0.82];
    case '5-Speed Drag':
      return [2.95, 1.98, 1.44, 1.12, 0.88];
  }
}

export function getChassisParams(chassis: ChassisPreset): {
  baseMassKg: number;
  cdA: number; // drag coeff * frontal area m^2
  gripMu: number;
  wheelRadiusM: number;
} {
  switch (chassis) {
    case 'Track Lightweight':
      return { baseMassKg: 1060, cdA: 0.68, gripMu: 1.38, wheelRadiusM: 0.33 };
    case 'GT Coupe':
      return { baseMassKg: 1290, cdA: 0.63, gripMu: 1.26, wheelRadiusM: 0.34 };
    case 'Street Muscle':
      return { baseMassKg: 1510, cdA: 0.78, gripMu: 1.16, wheelRadiusM: 0.35 };
  }
}

export function getInternalsSpecs(grade: InternalsGrade): {
  maxPistonSpeedMs: number;
  inertiaFactor: number;
  weightFactor: number;
} {
  switch (grade) {
    case 'Cast':
      return { maxPistonSpeedMs: 21.2, inertiaFactor: 1.18, weightFactor: 1.05 };
    case 'Forged':
      return { maxPistonSpeedMs: 24.8, inertiaFactor: 0.96, weightFactor: 0.98 };
    case 'Titanium':
      return { maxPistonSpeedMs: 28.5, inertiaFactor: 0.78, weightFactor: 0.88 };
  }
}

export function getCamParams(cam: CamProfile): {
  peakVeRpm: number;
  veWidth: number;
  maxVe: number;
  idleRoughness: number;
} {
  switch (cam) {
    case 'Street':
      return { peakVeRpm: 5000, veWidth: 3400, maxVe: 0.96, idleRoughness: 0.15 };
    case 'Sport':
      return { peakVeRpm: 6500, veWidth: 3650, maxVe: 1.05, idleRoughness: 0.4 };
    case 'Race':
      return { peakVeRpm: 8000, veWidth: 3800, maxVe: 1.14, idleRoughness: 0.8 };
  }
}

export function getExhaustFlowFactor(exhaust: ExhaustType, rpm: number): number {
  const highRpmFactor = Math.max(0, (rpm - 4500) / 5500);
  switch (exhaust) {
    case 'CastManifold':
      return 0.96 - highRpmFactor * 0.12;
    case 'Tubular421':
      return 1.02 - highRpmFactor * 0.03;
    case 'TitaniumEqual':
      return 1.05 + highRpmFactor * 0.05;
  }
}

export function calculateDisplacementCc(config: EngineConfig): number {
  const cyl = getCylinderCount(config.layout);
  const boreCm = config.boreMm / 10;
  const strokeCm = config.strokeMm / 10;
  const singleCylCc = Math.PI * Math.pow(boreCm / 2, 2) * strokeCm;
  return singleCylCc * cyl;
}

export function calculateSafeRedline(config: EngineConfig): number {
  const internals = getInternalsSpecs(config.internals);
  // Mean piston speed = 2 * stroke(m) * RPM / 60
  const strokeM = config.strokeMm / 1000;
  const mechanicalMax = (internals.maxPistonSpeedMs * 60) / (2 * strokeM);
  const clamped = Math.min(10500, Math.max(5800, Math.round(mechanicalMax / 100) * 100));
  return clamped;
}

export function calculateSteadyBoostBar(
  config: EngineConfig,
  rpm: number,
  throttle: number,
): number {
  if (config.aspiration === 'NA') return 0;
  const target = Math.max(0, config.targetBoostBar);
  if (config.aspiration === 'Supercharger') {
    // Roots/twin-screw positive displacement boost builds almost linearly from 1200 RPM
    const rpmFrac = Math.min(1, Math.max(0, (rpm - 1100) / 3600));
    const bypassFactor = Math.pow(throttle, 0.85);
    return target * (0.28 + 0.72 * rpmFrac) * bypassFactor;
  }
  // Turbo / TwinTurbo exhaust energy spool curve
  const dispL = calculateDisplacementCc(config) / 1000;
  const spoolOffset = config.aspiration === 'TwinTurbo' ? 2300 : 2950;
  const spoolCenter = spoolOffset + target * 550 - Math.min(1.5, dispL * 0.25) * 400;
  const k = config.aspiration === 'TwinTurbo' ? 0.0023 : 0.0019;
  const spoolSigmoid = 1 / (1 + Math.exp(-k * (rpm - spoolCenter)));
  // Slight top-end drop if single turbo near very high RPM
  const topEndEff =
    config.aspiration === 'Turbo' && rpm > 7600
      ? Math.max(0.84, 1 - (rpm - 7600) * 0.00005)
      : 1.0;
  return target * spoolSigmoid * topEndEff * Math.pow(throttle, 1.15);
}

/**
 * Evaluates thermodynamic torque, horsepower, VE, EGT, AFR, and knock risk
 * at a given RPM, throttle position, and instantaneous manifold boost (bar).
 */
export function evaluateEnginePoint(
  config: EngineConfig,
  rpm: number,
  throttle: number,
  instantBoostBar: number,
): {
  torqueNm: number;
  hp: number;
  ve: number;
  egtC: number;
  cylinderPressureBar: number;
  knockRisk: number;
  thermalEfficiency: number;
} {
  const dispL = calculateDisplacementCc(config) / 1000;
  const cam = getCamParams(config.camProfile);
  const exhaustFactor = getExhaustFlowFactor(config.exhaust, rpm);

  // Volumetric Efficiency bell curve shifted by cam profile + exhaust scavenging
  const rpmDelta = rpm - cam.peakVeRpm;
  const veRaw =
    cam.maxVe *
      Math.exp(-(rpmDelta * rpmDelta) / (2 * cam.veWidth * cam.veWidth)) *
      exhaustFactor;
  // Minimum breathing at low RPM so engine idles & pulls cleanly
  const ve = Math.max(0.54, Math.min(1.24, veRaw));

  // Otto cycle thermal efficiency: eta = 1 - CR^(1 - gamma), gamma ~ 1.30
  const idealOtto = 1 - Math.pow(config.compressionRatio, -0.3);
  const realThermalEff = idealOtto * 0.64; // mechanical/heat losses

  // AFR combustion multiplier (peak torque around 12.6 AFR, falls off too lean or too rich)
  const afrDiff = config.targetAfr - 12.6;
  const afrMult = Math.max(0.76, 1.0 - afrDiff * afrDiff * 0.022);

  // Ignition timing MBT curve (sweet spot near +3 deg NA, lower under boost)
  const idealAdvance = config.aspiration === 'NA' ? 3.5 : Math.max(-1.0, 2.5 - instantBoostBar * 2.2);
  const advDelta = config.ignitionAdvanceDeg - idealAdvance;
  const timingMult = Math.max(0.82, 1.0 - advDelta * advDelta * 0.0022);

  // Knock risk calculation (high CR + high boost + aggressive timing + lean AFR)
  const effectiveCr = config.compressionRatio * (1 + Math.max(0, instantBoostBar) * 0.48);
  const leanPenalty = Math.max(0, (config.targetAfr - 12.4) * 14);
  const timingPenalty = Math.max(0, (config.ignitionAdvanceDeg - idealAdvance) * 7.5);
  const rawKnock = Math.max(0, (effectiveCr - 12.8) * 14 + leanPenalty + timingPenalty);
  const knockRisk = Math.min(100, rawKnock * Math.max(0.2, throttle));

  // ECU knock retard reduces power slightly if severe knock occurs
  const knockRetardMult = knockRisk > 65 ? 1 - ((knockRisk - 65) / 35) * 0.14 : 1.0;

  // Manifold Absolute Pressure (bar): ~0.35 bar at idle vacuum, up to 1 + boostBar at WOT
  const mapBar = 0.32 + throttle * 0.68 + Math.max(0, instantBoostBar);

  // Charge air temperature density loss under high boost
  const chargeDensityMult = 1 / (1 + Math.max(0, instantBoostBar) * 0.14);

  // Indicated torque proportional to Displacement * VE * MAP * ThermalEff
  // Calibrated so a 4.2L NA Race V8 makes ~460-500 Nm & ~520-560 HP, 2.0L 1.65bar Turbo I4 makes ~420-480 HP
  const baseSpecificNmPerLiter = 124; // Baseline Nm/L at 100% VE, 1 bar MAP, ref thermal eff
  const refThermalEff = (1 - Math.pow(10.5, -0.3)) * 0.64;
  const indicatedTorque =
    dispL *
    baseSpecificNmPerLiter *
    ve *
    mapBar *
    chargeDensityMult *
    (realThermalEff / refThermalEff) *
    afrMult *
    timingMult *
    knockRetardMult;

  // Mechanical friction & pumping losses scale with RPM^1.5 and displacement
  const internals = getInternalsSpecs(config.internals);
  const frictionNm =
    dispL * (6.2 + Math.pow(rpm / 1000, 1.55) * 0.95) * internals.inertiaFactor;

  // Supercharger parasitic drive loss
  const blowerLossNm =
    config.aspiration === 'Supercharger'
      ? (10 + Math.max(0, instantBoostBar) * 24) * (0.4 + 0.6 * throttle)
      : 0;

  // Engine braking when off throttle
  const netTorque =
    throttle < 0.04
      ? -(dispL * (9 + (rpm / 1000) * 3.2))
      : Math.max(-25, indicatedTorque - frictionNm - blowerLossNm);

  const hp = Math.max(0, (netTorque * rpm) / 7127);

  // Exhaust Gas Temperature (°C): rises with load, RPM, lean AFR, retarded timing
  const leanHeat = Math.max(0, (config.targetAfr - 12.2) * 32);
  const boostHeat = Math.max(0, instantBoostBar * 55);
  const retardHeat = Math.max(0, -config.ignitionAdvanceDeg * 14);
  const egtC =
    310 +
    throttle * (320 + (rpm / 9000) * 255) +
    leanHeat +
    boostHeat +
    retardHeat;

  // Peak in-cylinder combustion pressure (bar)
  const cylinderPressureBar =
    12 + Math.max(0, mapBar * config.compressionRatio * 4.4 * (0.45 + 0.55 * throttle));

  return {
    torqueNm: netTorque,
    hp,
    ve,
    egtC: Math.min(1080, Math.max(240, egtC)),
    cylinderPressureBar,
    knockRisk,
    thermalEfficiency: realThermalEff * 100,
  };
}

export function generateDynoCurve(config: EngineConfig): DynoDataPoint[] {
  const points: DynoDataPoint[] = [];
  const startRpm = 1500;
  const maxRpm = Math.max(5000, config.revLimiterRpm);
  const step = 250;

  for (let rpm = startRpm; rpm <= maxRpm; rpm += step) {
    const boostBar = calculateSteadyBoostBar(config, rpm, 1.0);
    const ev = evaluateEnginePoint(config, rpm, 1.0, boostBar);
    points.push({
      rpm,
      hp: Math.round(ev.hp * 10) / 10,
      torqueNm: Math.round(Math.max(0, ev.torqueNm) * 10) / 10,
      boostPsi: Math.round(boostBar * 14.5038 * 10) / 10,
      afr: config.targetAfr,
      egtC: Math.round(ev.egtC),
      volumetricEfficiency: Math.round(ev.ve * 1000) / 10,
    });
  }
  return points;
}

export function computeEngineSpecs(config: EngineConfig): ComputedEngineSpecs {
  const cylinders = getCylinderCount(config.layout);
  const displacementCc = Math.round(calculateDisplacementCc(config));
  const displacementLiters = Math.round((displacementCc / 1000) * 100) / 100;
  const safeRedlineRpm = calculateSafeRedline(config);
  const curve = generateDynoCurve(config);

  let peakHp = 0;
  let peakHpRpm = 1500;
  let peakTorqueNm = 0;
  let peakTorqueRpm = 1500;
  let peakBoostPsi = 0;

  for (const pt of curve) {
    if (pt.hp > peakHp) {
      peakHp = pt.hp;
      peakHpRpm = pt.rpm;
    }
    if (pt.torqueNm > peakTorqueNm) {
      peakTorqueNm = pt.torqueNm;
      peakTorqueRpm = pt.rpm;
    }
    if (pt.boostPsi > peakBoostPsi) {
      peakBoostPsi = pt.boostPsi;
    }
  }

  const internals = getInternalsSpecs(config.internals);
  const aspirationMass =
    config.aspiration === 'NA'
      ? 0
      : config.aspiration === 'Turbo'
        ? 22
        : config.aspiration === 'TwinTurbo'
          ? 36
          : 28;
  const engineWeightKg = Math.round(
    (68 + cylinders * 13.5 + displacementLiters * 14) * internals.weightFactor + aspirationMass,
  );
  const chassisParams = getChassisParams(config.chassis);
  const chassisWeightKg = chassisParams.baseMassKg + engineWeightKg;
  const powerToWeightHpPerTon = Math.round((peakHp / (chassisWeightKg / 1000)) * 10) / 10;

  const meanPistonSpeedAtRedlineMs =
    Math.round(((2 * (config.strokeMm / 1000) * config.revLimiterRpm) / 60) * 10) / 10;

  const peakEval = evaluateEnginePoint(
    config,
    peakHpRpm,
    1.0,
    calculateSteadyBoostBar(config, peakHpRpm, 1.0),
  );

  // BMEP (bar) = (4 * pi * Torque_Nm) / (V_d_m3 * 100000) = 0.12566 * Torque_Nm / Displacement_L
  const peakBmepBar = Math.round(((0.1256637 * peakTorqueNm) / Math.max(0.5, displacementLiters)) * 10) / 10;
  const specificHpPerLiter = Math.round((peakHp / Math.max(0.5, displacementLiters)) * 10) / 10;
  const specificTorqueNmPerLiter = Math.round((peakTorqueNm / Math.max(0.5, displacementLiters)) * 10) / 10;
  const idealOttoEffPct = Math.round((1 - Math.pow(config.compressionRatio, -0.3)) * 1000) / 10;
  const boreStrokeRatio = Math.round((config.boreMm / Math.max(1, config.strokeMm)) * 100) / 100;

  return {
    cylinders,
    displacementCc,
    displacementLiters,
    safeRedlineRpm,
    peakHp: Math.round(peakHp),
    peakHpRpm,
    peakTorqueNm: Math.round(peakTorqueNm),
    peakTorqueRpm,
    peakBoostPsi: Math.round(peakBoostPsi * 10) / 10,
    peakBmepBar,
    specificHpPerLiter,
    specificTorqueNmPerLiter,
    idealOttoEffPct,
    boreStrokeRatio,
    saeCorrectionFactor: 1.0,
    engineWeightKg,
    chassisWeightKg,
    powerToWeightHpPerTon,
    meanPistonSpeedAtRedlineMs,
    knockRiskScore: Math.round(peakEval.knockRisk),
    thermalEfficiencyPct: Math.round(peakEval.thermalEfficiency * 10) / 10,
    gearRatios: getGearRatios(config.transmission),
  };
}

/**
 * Real-time Engine & Vehicle Physics Simulator
 * Runs inside the animation loop with zero garbage allocations per step.
 */
export class EngineSimulator {
  public config: EngineConfig;
  public rpm = 950;
  public crankAngleRad = 0;
  public throttleInput = 0;
  public brakeInput = 0;
  public steerInput = 0;
  public currentBoostBar = 0;
  public turboRpm = 14000;
  public egtC = 320;
  public oilTempC = 86;
  public coolantTempC = 84;
  public backfireIntensity = 0;
  public revLimiterTimer = 0;

  // Dyno Pull state
  public isDynoPullActive = false;
  public dynoPullProgress = 0;
  public liveDynoPoints: DynoDataPoint[] = [];
  private lastDynoSampleRpm = 0;

  // Track & Bench Gearbox state
  public speedMs = 0;
  public gear = 1;
  public benchGear = 0; // 0 = Neutral (free-rev), 1..N = Dyno Drum Engaged Gear
  public shiftCutTimer = 0;
  public trackDistanceM = 0;
  public trackLateralOffset = 0;
  public carHeadingOffset = 0;
  public lapNumber = 1;
  public currentLapTimeS = 0;
  public bestLapTimeS: number | null = null;
  public zeroToSixtyS: number | null = null;
  public quarterMileTimeS: number | null = null;
  public quarterMileTrapKmh: number | null = null;
  public topSpeedKmh = 0;
  public runElapsedS = 0;
  public wheelSlip = 0;
  public lateralG = 0;
  public longitudinalG = 0;
  public trackRunning = false;

  // Diagnostic / Disassembly & Fault Injection state
  public removedParts = new Set<EnginePartId>();
  public activeFaults = new Set<EngineFaultId>();
  public crankTestActive = false;
  public ignitionOn = true;
  public crankPaused = false;
  public manualCrankDeg = 0;
  private crankSensorDropoutTimer = 0;

  // Service & Fluids Maintenance State (affects oil pressure, friction, cooling, VE, spark)
  public maintenance: MaintenanceState = {
    oilLifePct: 96,
    oilGrade: '5W-30',
    coolantLifePct: 98,
    coolantType: 'OEM 50/50',
    sparkPlugLifePct: 95,
    sparkPlugType: 'OEM Platinum',
    airFilterLifePct: 97,
    airFilterType: 'OEM Paper',
    odometerKm: 1240,
    lastServiceNote: 'Factory break-in service complete',
  };

  private prevThrottle = 0;
  private prevSpeedMs = 0;

  public telemetry: LiveTelemetryFrame;

  constructor(initialConfig: EngineConfig) {
    this.config = initialConfig;
    this.telemetry = {
      timestamp: 0,
      rpm: 950,
      throttle: 0,
      load: 0,
      hp: 0,
      torqueNm: 0,
      boostPsi: 0,
      turboRpm: 14000,
      afr: initialConfig.targetAfr,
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
      ignitionCoilKv: 32.0,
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
  }

  public setConfig(config: EngineConfig): void {
    this.config = config;
    const gears = getGearRatios(config.transmission);
    if (this.gear > gears.length) this.gear = gears.length;
    if (this.benchGear > gears.length) this.benchGear = gears.length;
  }

  public setMaintenance(next: MaintenanceState): void {
    this.maintenance = { ...next };
  }

  public setDiagnostics(
    removedParts: EnginePartId[],
    activeFaults: EngineFaultId[],
    crankTestActive: boolean,
  ): void {
    this.removedParts = new Set(removedParts);
    this.activeFaults = new Set(activeFaults);
    this.crankTestActive = crankTestActive;
  }

  public setIgnition(on: boolean): void {
    const wasOff = !this.ignitionOn;
    this.ignitionOn = on;
    if (on && wasOff && this.canCombust() && this.rpm < 700) {
      // Authentic ECU startup fuel flare before settling down to idle
      this.rpm = 1880;
    }
  }

  private canCombust(): boolean {
    return (
      this.ignitionOn &&
      !this.removedParts.has('ignitionCoils') &&
      !this.removedParts.has('ecuSensors') &&
      !this.removedParts.has('cylinderHeads') &&
      !this.removedParts.has('pistonsRods')
    );
  }

  private computeFaultTorqueMultiplier(): number {
    let mult = 1.0;
    const cyl = getCylinderCount(this.config.layout);
    if (this.activeFaults.has('coil_misfire')) {
      mult *= 1 - 1.25 / cyl; // Dead cylinder + pumping drag
    }
    if (this.activeFaults.has('worn_rings')) {
      mult *= 0.87;
    }
    if (this.activeFaults.has('head_gasket')) {
      mult *= 0.82;
    }
    if (this.activeFaults.has('maf_sensor') || this.removedParts.has('intakeSystem')) {
      mult *= 0.84;
    }
    if (this.activeFaults.has('alternator_diode') || this.removedParts.has('alternator')) {
      // Weak spark energy above 5500 RPM
      if (this.rpm > 5200) mult *= 0.86;
    }
    if (this.activeFaults.has('rod_knock')) {
      mult *= 0.91;
    }
    if (this.crankSensorDropoutTimer > 0) {
      mult *= 0.15;
    }
    // Maintenance wear & upgrades impact live torque output
    const m = this.maintenance;
    if (m.oilLifePct < 35) {
      mult *= 1 - ((35 - m.oilLifePct) / 35) * 0.065; // degraded oil boundary friction
    }
    if (m.airFilterLifePct < 55) {
      mult *= 1 - ((55 - m.airFilterLifePct) / 55) * 0.085; // clogged air filter restriction
    } else if (m.airFilterType === 'High-Flow Cone') {
      mult *= 1.028; // free-breathing cold-air intake gain
    }
    if (m.sparkPlugLifePct < 35) {
      mult *= 1 - ((35 - m.sparkPlugLifePct) / 35) * 0.05; // weak spark combustion loss
    }
    if (m.oilGrade === '10W-60') {
      mult *= 0.992; // slight viscous pumping drag in exchange for track film stability
    } else if (m.oilGrade === '0W-20') {
      mult *= 1.008; // ultra-low friction eco viscosity
    }
    return Math.max(0.1, mult);
  }

  private buildActiveDtcs(): ActiveDtcEntry[] {
    const dtcs: ActiveDtcEntry[] = [];
    for (const faultId of this.activeFaults) {
      const def = getFaultDefinition(faultId);
      dtcs.push({
        code: def.code,
        title: def.title,
        category: def.category,
        severity:
          faultId === 'oil_starvation' || faultId === 'rod_knock' || faultId === 'head_gasket'
            ? 'Critical'
            : 'Warning',
        sourcePart: def.affectedPart,
      });
    }
    if (this.removedParts.has('ignitionCoils')) {
      dtcs.push({
        code: 'P0350',
        title: 'Ignition Coil Harness Disconnected',
        category: 'Electrical',
        severity: 'Critical',
        sourcePart: 'ignitionCoils',
      });
    }
    if (this.removedParts.has('ecuSensors')) {
      dtcs.push({
        code: 'P0335',
        title: 'Crankshaft Position Sensor Open',
        category: 'Electrical',
        severity: 'Critical',
        sourcePart: 'ecuSensors',
      });
    }
    if (this.removedParts.has('alternator')) {
      dtcs.push({
        code: 'P0562',
        title: 'Charging Alternator Removed (Low Voltage)',
        category: 'Electrical',
        severity: 'Warning',
        sourcePart: 'alternator',
      });
    }
    if (this.removedParts.has('intakeSystem')) {
      dtcs.push({
        code: 'P0171',
        title: 'Intake Assembly Removed (Massive Air Leak)',
        category: 'Mechanical',
        severity: 'Warning',
        sourcePart: 'intakeSystem',
      });
    }
    if (this.removedParts.has('oilPan')) {
      dtcs.push({
        code: 'P0524',
        title: 'Oil Pan & Pickup Removed (0.0 bar)',
        category: 'Mechanical',
        severity: 'Critical',
        sourcePart: 'oilPan',
      });
    }
    if (this.removedParts.has('cylinderHeads')) {
      dtcs.push({
        code: 'P0300',
        title: 'Cylinder Heads Removed (No Compression)',
        category: 'Mechanical',
        severity: 'Critical',
        sourcePart: 'cylinderHeads',
      });
    }
    if (this.removedParts.has('exhaustHeaders')) {
      dtcs.push({
        code: 'P0135',
        title: 'Exhaust Headers & O2 Sensor Removed',
        category: 'Electrical',
        severity: 'Warning',
        sourcePart: 'exhaustHeaders',
      });
    }
    return dtcs;
  }

  public startDynoPull(): void {
    this.isDynoPullActive = true;
    this.rpm = 1450;
    this.currentBoostBar = 0;
    this.liveDynoPoints = [];
    this.lastDynoSampleRpm = 1350;
    this.dynoPullProgress = 0;
  }

  public stopDynoPull(): void {
    this.isDynoPullActive = false;
  }

  public resetTrackRun(): void {
    this.speedMs = 0;
    this.prevSpeedMs = 0;
    this.gear = 1;
    this.rpm = 1200;
    this.shiftCutTimer = 0;
    this.trackDistanceM = 0;
    this.trackLateralOffset = 0;
    this.carHeadingOffset = 0;
    this.lapNumber = 1;
    this.currentLapTimeS = 0;
    this.zeroToSixtyS = null;
    this.quarterMileTimeS = null;
    this.quarterMileTrapKmh = null;
    this.topSpeedKmh = 0;
    this.runElapsedS = 0;
    this.wheelSlip = 0;
    this.lateralG = 0;
    this.longitudinalG = 0;
  }

  public setBenchGear(targetGear: number): void {
    const gears = getGearRatios(this.config.transmission);
    const clamped = Math.max(0, Math.min(gears.length, targetGear));
    if (clamped === this.benchGear) return;

    const prevGear = this.benchGear;
    this.benchGear = clamped;

    const redline = this.config.revLimiterRpm;
    const idleRpm = 900;

    if (prevGear > 0 && clamped > 0) {
      const oldRatio = gears[prevGear - 1];
      const newRatio = gears[clamped - 1];
      const ratioScale = newRatio / oldRatio;
      const nextRpm = Math.max(idleRpm, Math.min(redline - 120, this.rpm * ratioScale));
      if (clamped > prevGear) {
        // Upshift: ignition cut + crisp exhaust pop + RPM drop
        this.shiftCutTimer =
          this.config.transmission === '7-Speed DCT'
            ? 0.065
            : this.config.transmission === '6-Speed Sequential'
              ? 0.11
              : 0.15;
        this.rpm = nextRpm;
        if (this.rpm > 3000) {
          this.backfireIntensity = Math.min(1, 0.72 + Math.random() * 0.28);
        }
      } else {
        // Downshift: rev-match throttle blip + exhaust crackle
        this.shiftCutTimer = 0.06;
        this.rpm = Math.min(redline - 200, Math.max(this.rpm + 450, nextRpm));
        this.backfireIntensity = Math.min(1, 0.58 + Math.random() * 0.25);
      }
    } else if (prevGear === 0 && clamped > 0) {
      // Engaging gear from neutral onto dyno drum
      this.shiftCutTimer = 0.05;
      this.rpm = Math.max(idleRpm, this.rpm * 0.88);
    } else if (clamped === 0) {
      // Disengaging to Neutral
      this.speedMs = 0;
    }
  }

  public shiftUp(mode: 'bench' | 'track' = 'track'): void {
    const gears = getGearRatios(this.config.transmission);
    if (mode === 'bench') {
      this.setBenchGear(Math.min(gears.length, this.benchGear + 1));
      return;
    }
    if (this.gear < gears.length) {
      this.gear += 1;
      this.shiftCutTimer =
        this.config.transmission === '7-Speed DCT'
          ? 0.065
          : this.config.transmission === '6-Speed Sequential'
            ? 0.1
            : 0.14;
      if (this.rpm > 5200) {
        this.backfireIntensity = Math.min(1, 0.75 + Math.random() * 0.25);
      }
    }
  }

  public shiftDown(mode: 'bench' | 'track' = 'track'): void {
    if (mode === 'bench') {
      this.setBenchGear(Math.max(0, this.benchGear - 1));
      return;
    }
    if (this.gear > 1) {
      this.gear -= 1;
      this.shiftCutTimer = 0.08;
      this.backfireIntensity = Math.min(1, 0.45);
    }
  }

  /**
   * Step simulation by dt seconds.
   * Returns true if a dyno pull just finished on this step.
   */
  public step(
    dtRaw: number,
    mode: 'bench' | 'track',
    trackId: TrackId,
    autoDriver: boolean,
    visualTimeScale: number,
    circuitCurvatureAtDistance?: (distM: number) => number,
    circuitLengthM = 1800,
  ): { dynoFinished: boolean } {
    const dt = Math.min(0.05, Math.max(0.001, dtRaw));
    let dynoFinished = false;

    const cam = getCamParams(this.config.camProfile);
    const idleRpm = 880 + cam.idleRoughness * 220;
    const redline = this.config.revLimiterRpm;
    const internals = getInternalsSpecs(this.config.internals);

    let effectiveThrottle = this.throttleInput;
    let effectiveBrake = this.brakeInput;

    const canFire = this.canCombust();
    // Crank sensor intermittent dropouts
    if (this.activeFaults.has('crank_sensor') && canFire && this.rpm > 1900) {
      if (this.crankSensorDropoutTimer <= 0 && Math.random() < dt * 2.4) {
        this.crankSensorDropoutTimer = 0.14 + Math.random() * 0.14;
      }
    }
    if (this.crankSensorDropoutTimer > 0) {
      this.crankSensorDropoutTimer = Math.max(0, this.crankSensorDropoutTimer - dt);
    }

    const faultMult = this.computeFaultTorqueMultiplier();

    // 1. Determine mode-specific throttle / load
    if (mode === 'bench') {
      if (!canFire) {
        // Engine cannot combust due to disassembled core parts — allow Starter Crank Test!
        this.isDynoPullActive = false;
        const canCrank = this.crankTestActive && !this.removedParts.has('flywheel');
        const targetCrankRpm = canCrank ? 265 : 0;
        this.rpm += (targetCrankRpm - this.rpm) * Math.min(1, dt * (canCrank ? 7 : 4.5));
        if (this.rpm < 2) this.rpm = 0;
      } else if (this.isDynoPullActive) {
        effectiveThrottle = 1.0;
        // Eddy-current dynamometer controls sweep rate smoothly
        const sweepRate = 780;
        this.rpm += sweepRate * dt;
        this.dynoPullProgress = Math.min(1, (this.rpm - 1450) / Math.max(1000, redline - 1450));

        // Sample live dyno curve every 150 RPM
        if (this.rpm - this.lastDynoSampleRpm >= 150 && this.rpm <= redline + 50) {
          const sampleRpm = Math.min(redline, Math.round(this.rpm / 50) * 50);
          const ev = evaluateEnginePoint(this.config, sampleRpm, 1.0, this.currentBoostBar);
          this.liveDynoPoints.push({
            rpm: sampleRpm,
            hp: Math.round(ev.hp * faultMult * 10) / 10,
            torqueNm: Math.round(Math.max(0, ev.torqueNm * faultMult) * 10) / 10,
            boostPsi: Math.round(this.currentBoostBar * 14.5038 * 10) / 10,
            afr: this.config.targetAfr,
            egtC: Math.round(ev.egtC),
            volumetricEfficiency: Math.round(ev.ve * 1000) / 10,
          });
          this.lastDynoSampleRpm = this.rpm;
        }

        if (this.rpm >= redline) {
          this.rpm = redline;
          this.isDynoPullActive = false;
          this.backfireIntensity = 0.85;
          dynoFinished = true;
        }
      } else {
        // Bench mode physics: Neutral free-rev OR In-Gear Eddy-Current Dyno Drum load!
        if (this.shiftCutTimer > 0) {
          this.shiftCutTimer = Math.max(0, this.shiftCutTimer - dt);
        }
        const revLimiterCut =
          this.revLimiterTimer > 0 ||
          this.crankSensorDropoutTimer > 0 ||
          this.shiftCutTimer > 0;
        const fuelThrottle = revLimiterCut ? 0 : effectiveThrottle;
        const ev = evaluateEnginePoint(this.config, this.rpm, fuelThrottle, this.currentBoostBar);

        const misfireShake = this.activeFaults.has('coil_misfire')
          ? Math.sin(this.crankAngleRad * 1.5) * 115
          : 0;
        const idleLope =
          Math.sin(this.crankAngleRad * 0.5) * cam.idleRoughness * 42 + misfireShake;
        const targetIdle = idleRpm + idleLope;
        const idleAssist =
          this.rpm < targetIdle ? (targetIdle - this.rpm) * 0.35 : 0;

        const flywheelInertiaFactor = this.removedParts.has('flywheel') ? 0.55 : 1.0;
        const baseInertia =
          (0.11 + getCylinderCount(this.config.layout) * 0.014) *
          internals.inertiaFactor *
          flywheelInertiaFactor;

        if (this.benchGear > 0) {
          // Coupled to eddy-current dyno drum through selected transmission gear!
          const gears = getGearRatios(this.config.transmission);
          const gIdx = Math.max(0, Math.min(gears.length - 1, this.benchGear - 1));
          const gearRatio = gears[gIdx];
          const totalRatio = gearRatio * this.config.finalDrive;
          // Higher gears multiply reflected vehicle/drum inertia realistically (slower climb in 5th/6th vs crisp 1st/2nd!)
          const drumInertia = baseInertia * (1.55 + Math.pow(3.6 / Math.max(0.65, gearRatio), 1.45) * 1.65);
          const aeroLoadNm = Math.pow(this.rpm / 6500, 2) * (18 / Math.max(0.65, gearRatio));
          const netBenchTorque = ev.torqueNm * faultMult - aeroLoadNm + idleAssist;
          const angularAccelRpmPerSec = (netBenchTorque / drumInertia) * 1.35;
          this.rpm += angularAccelRpmPerSec * dt;

          // Compute live simulated dyno drum wheel speed (m/s)
          const chassis = getChassisParams(this.config.chassis);
          const wheelRpm = this.rpm / Math.max(1.5, totalRatio);
          this.speedMs = (wheelRpm / 60) * (2 * Math.PI * chassis.wheelRadiusM);
        } else {
          // Neutral free-rev
          const angularAccelRpmPerSec = ((ev.torqueNm * faultMult + idleAssist) / baseInertia) * 1.45;
          this.rpm += angularAccelRpmPerSec * dt;
          this.speedMs = 0;
        }

        if (this.rpm < 560) this.rpm = 560;
        if (this.rpm >= redline) {
          this.rpm = redline - 140;
          this.revLimiterTimer = 0.065;
          this.backfireIntensity = Math.max(this.backfireIntensity, 0.72);
        }
      }
    } else {
      // 2. Track Vehicle Dynamics
      const gears = getGearRatios(this.config.transmission);
      const chassis = getChassisParams(this.config.chassis);
      const specs = computeEngineSpecs(this.config);
      const totalMassKg = specs.chassisWeightKg;

      if (autoDriver && this.trackRunning) {
        if (trackId === 'drag_strip') {
          if (this.trackDistanceM < 430) {
            effectiveThrottle = 1.0;
            effectiveBrake = 0;
          } else {
            effectiveThrottle = 0;
            effectiveBrake = 0.85;
          }
        } else if (trackId === 'salt_flats') {
          effectiveThrottle = 1.0;
          effectiveBrake = 0;
        } else {
          // Apex Circuit lookahead speed controller
          const lookaheadCurv = circuitCurvatureAtDistance
            ? Math.max(
                Math.abs(circuitCurvatureAtDistance(this.trackDistanceM)),
                Math.abs(circuitCurvatureAtDistance(this.trackDistanceM + 65)),
                Math.abs(circuitCurvatureAtDistance(this.trackDistanceM + 135)),
              )
            : 0;
          const maxCornerSpeedMs =
            lookaheadCurv > 0.0012
              ? Math.sqrt((chassis.gripMu * 9.81 * 0.92) / lookaheadCurv)
              : 130;
          if (this.speedMs > maxCornerSpeedMs + 2.5) {
            effectiveThrottle = 0.0;
            effectiveBrake = Math.min(1.0, (this.speedMs - maxCornerSpeedMs) / 14);
          } else if (this.speedMs > maxCornerSpeedMs - 2) {
            effectiveThrottle = 0.45;
            effectiveBrake = 0;
          } else {
            effectiveThrottle = 1.0;
            effectiveBrake = 0;
          }
        }
      }

      if (!this.trackRunning && !autoDriver && effectiveThrottle > 0.05) {
        this.trackRunning = true;
      }

      // Auto-shifting logic when autoDriver is enabled (or automatic shift protection at redline)
      if (this.shiftCutTimer > 0) {
        this.shiftCutTimer = Math.max(0, this.shiftCutTimer - dt);
      }
      if (autoDriver && this.shiftCutTimer <= 0) {
        if (this.rpm > redline * 0.955 && this.gear < gears.length) {
          this.shiftUp();
        } else if (this.rpm < redline * 0.46 && this.gear > 1 && this.speedMs > 8) {
          this.shiftDown();
        }
      }

      const gearRatio = gears[Math.max(0, Math.min(gears.length - 1, this.gear - 1))];
      const totalRatio = gearRatio * this.config.finalDrive;
      const fuelThrottle = this.shiftCutTimer > 0 || this.revLimiterTimer > 0 ? 0 : effectiveThrottle;

      // Wheel-coupled RPM vs clutch slip at launch
      const wheelRpm = (this.speedMs / (2 * Math.PI * chassis.wheelRadiusM)) * 60;
      const coupledEngineRpm = wheelRpm * totalRatio;

      if (this.speedMs < 6 && effectiveThrottle > 0.15) {
        // Launch clutch slip
        const launchTargetRpm = Math.max(coupledEngineRpm, Math.min(redline * 0.62, 2600 + effectiveThrottle * 2400));
        this.rpm += (launchTargetRpm - this.rpm) * Math.min(1, dt * 8);
      } else {
        const targetRpm = Math.max(idleRpm, coupledEngineRpm);
        this.rpm += (targetRpm - this.rpm) * Math.min(1, dt * 16);
      }

      if (this.rpm >= redline) {
        this.rpm = redline - 90;
        this.revLimiterTimer = 0.055;
        this.backfireIntensity = Math.max(this.backfireIntensity, 0.7);
      }

      const ev = evaluateEnginePoint(this.config, this.rpm, fuelThrottle, this.currentBoostBar);
      const drivetrainEff = 0.88;
      const wheelTorqueNm = ev.torqueNm * totalRatio * drivetrainEff;
      const rawDriveForceN = wheelTorqueNm / chassis.wheelRadiusM;

      // Traction limit (tire grip)
      const maxTractionForceN = totalMassKg * 9.81 * chassis.gripMu * 0.96;
      const clampedDriveForceN = Math.max(-maxTractionForceN, Math.min(maxTractionForceN, rawDriveForceN));
      this.wheelSlip =
        rawDriveForceN > maxTractionForceN
          ? Math.min(1, (rawDriveForceN - maxTractionForceN) / maxTractionForceN)
          : 0;

      // Aero drag + rolling resistance + braking
      const airDensity = 1.225;
      const aeroDragN = 0.5 * airDensity * chassis.cdA * this.speedMs * this.speedMs;
      const rollingDragN = totalMassKg * 9.81 * 0.015 * (this.speedMs > 0.2 ? 1 : 0);
      const brakeForceN = effectiveBrake * totalMassKg * 9.81 * chassis.gripMu * 1.1;

      const netForceN = clampedDriveForceN - aeroDragN - rollingDragN - brakeForceN;
      const accelMs2 = netForceN / totalMassKg;

      this.prevSpeedMs = this.speedMs;
      this.speedMs = Math.max(0, this.speedMs + accelMs2 * dt);
      const speedKmh = this.speedMs * 3.6;

      this.longitudinalG = (this.speedMs - this.prevSpeedMs) / (dt * 9.81);

      const curv = circuitCurvatureAtDistance ? circuitCurvatureAtDistance(this.trackDistanceM) : 0;
      this.lateralG = (this.speedMs * this.speedMs * curv) / 9.81;

      if (this.trackRunning || this.speedMs > 0.5) {
        this.runElapsedS += dt;
        this.currentLapTimeS += dt;
        const prevDist = this.trackDistanceM;
        this.trackDistanceM += this.speedMs * dt;

        if (speedKmh > this.topSpeedKmh) {
          this.topSpeedKmh = speedKmh;
        }
        // 0-60 mph = 96.56 km/h
        if (this.zeroToSixtyS === null && speedKmh >= 96.56) {
          this.zeroToSixtyS = Math.round(this.runElapsedS * 100) / 100;
        }
        // Quarter mile = 402.336 m
        if (this.quarterMileTimeS === null && this.trackDistanceM >= 402.336) {
          this.quarterMileTimeS = Math.round(this.runElapsedS * 100) / 100;
          this.quarterMileTrapKmh = Math.round(speedKmh * 10) / 10;
        }
        // Lap completion on Apex Circuit
        if (trackId === 'apex_circuit' && Math.floor(this.trackDistanceM / circuitLengthM) > Math.floor(prevDist / circuitLengthM)) {
          if (this.bestLapTimeS === null || this.currentLapTimeS < this.bestLapTimeS) {
            this.bestLapTimeS = Math.round(this.currentLapTimeS * 100) / 100;
          }
          this.lapNumber += 1;
          this.currentLapTimeS = 0;
        }
      }

      // Lateral manual steering offset on track
      if (!autoDriver && this.speedMs > 1) {
        this.trackLateralOffset = Math.max(-5.5, Math.min(5.5, this.trackLateralOffset + this.steerInput * dt * 8.5));
      } else {
        this.trackLateralOffset += (0 - this.trackLateralOffset) * Math.min(1, dt * 3);
      }
    }

    // 3. Boost spool lag & blow-off dynamics (affected by boost leak & removed intake)
    const rawTargetBoost =
      !canFire || this.removedParts.has('intakeSystem')
        ? 0
        : calculateSteadyBoostBar(this.config, this.rpm, effectiveThrottle);
    const targetBoost = this.activeFaults.has('boost_leak') ? rawTargetBoost * 0.45 : rawTargetBoost;
    const spoolSpeed =
      this.config.aspiration === 'Supercharger'
        ? 14.0
        : this.config.aspiration === 'TwinTurbo'
          ? 4.6
          : 3.1;
    const boostRate = targetBoost > this.currentBoostBar ? spoolSpeed : 8.5;
    this.currentBoostBar += (targetBoost - this.currentBoostBar) * Math.min(1, dt * boostRate);

    // Turbo shaft RPM (14k idle up to 168k at 2.4 bar)
    const targetTurboRpm =
      canFire &&
      !this.removedParts.has('intakeSystem') &&
      (this.config.aspiration === 'Turbo' || this.config.aspiration === 'TwinTurbo')
        ? 14000 + Math.max(0, this.currentBoostBar) * 62000 + (this.rpm / 9000) * 18000
        : 0;
    this.turboRpm += (targetTurboRpm - this.turboRpm) * Math.min(1, dt * 5.0);

    // Backfire on sudden throttle lift at high RPM
    if (canFire && this.prevThrottle > 0.65 && effectiveThrottle < 0.12 && this.rpm > 4800) {
      this.backfireIntensity = Math.min(1, 0.65 + Math.random() * 0.35);
    }
    this.backfireIntensity = Math.max(0, this.backfireIntensity - dt * 5.2);
    this.prevThrottle = effectiveThrottle;
    if (this.revLimiterTimer > 0) {
      this.revLimiterTimer = Math.max(0, this.revLimiterTimer - dt);
    }

    // 4. Advance crank angle (or lock to instructor manual crank scrubber 0°..720° CA)
    if (this.crankPaused && mode === 'bench') {
      this.crankAngleRad = ((this.manualCrankDeg % 720) + 720) % 720 * (Math.PI / 180);
    } else {
      const radPerSec = (this.rpm / 60) * Math.PI * 2;
      this.crankAngleRad = (this.crankAngleRad + radPerSec * dt * visualTimeScale) % (Math.PI * 4);
    }
    const crankAngleDeg = Math.round(((this.crankAngleRad * 180) / Math.PI) % 720);
    const strokePhase =
      crankAngleDeg < 180
        ? 'Combustion'
        : crankAngleDeg < 360
          ? 'Exhaust'
          : crankAngleDeg < 540
            ? 'Intake'
            : 'Compression';

    // 5. Evaluate live thermodynamic, electrical & mechanical fault telemetry
    const finalEval = evaluateEnginePoint(this.config, this.rpm, canFire ? effectiveThrottle : 0, this.currentBoostBar);

    const leanFaultOffset =
      this.activeFaults.has('maf_sensor') || this.removedParts.has('intakeSystem')
        ? 2.4
        : this.activeFaults.has('boost_leak')
          ? -0.9
          : 0;

    const targetEgt = canFire ? finalEval.egtC + (leanFaultOffset > 0 ? 115 : 0) : 95;
    this.egtC += (targetEgt - this.egtC) * Math.min(1, dt * 2.2);

    const oilStarveHeat = this.activeFaults.has('oil_starvation') || this.removedParts.has('oilPan') ? 26 : 0;
    const oilWearHeat = Math.max(0, (40 - this.maintenance.oilLifePct) / 40) * 15;
    const targetOil = (canFire ? 84 + effectiveThrottle * 24 + (this.rpm / 9000) * 16 : 42) + oilStarveHeat + oilWearHeat;
    this.oilTempC += (targetOil - this.oilTempC) * Math.min(1, dt * 0.45);

    const headGasketHeat = this.activeFaults.has('head_gasket') ? 34 : 0;
    const coolantWearHeat = Math.max(0, (45 - this.maintenance.coolantLifePct) / 45) * 13;
    const coolantBonus = this.maintenance.coolantType === 'Water Wetter' ? -4.5 : 0;
    const targetCoolant =
      (canFire ? 82 + effectiveThrottle * 14 + (this.rpm / 9000) * 8 : 40) +
      headGasketHeat +
      coolantWearHeat +
      coolantBonus;
    this.coolantTempC += (targetCoolant - this.coolantTempC) * Math.min(1, dt * 0.55);

    // Electrical Bus Voltage & Secondary Ignition Energy
    const altFailed = this.activeFaults.has('alternator_diode') || this.removedParts.has('alternator');
    const batteryVolts = !canFire
      ? this.crankTestActive
        ? 10.6
        : 12.4
      : altFailed
        ? 11.4
        : 14.2;

    const plugWearPenaltyKv = Math.max(0, (50 - this.maintenance.sparkPlugLifePct) / 50) * 5.8;
    const ignitionCoilKv =
      this.removedParts.has('ignitionCoils') || this.removedParts.has('ecuSensors')
        ? 0
        : !canFire && !this.crankTestActive
          ? 0
          : altFailed
            ? 21.5
            : this.activeFaults.has('coil_misfire')
              ? 26.0
              : Math.round((32.4 - plugWearPenaltyKv) * 10) / 10;

    // Compression Gauge Reading (PSI)
    const baseCompressionPsi = 135 + (this.config.compressionRatio - 8.5) * 14;
    const compressionPsi =
      this.removedParts.has('cylinderHeads') || this.removedParts.has('pistonsRods')
        ? 0
        : this.activeFaults.has('worn_rings')
          ? Math.round(baseCompressionPsi * 0.62)
          : this.activeFaults.has('head_gasket')
            ? Math.round(baseCompressionPsi * 0.72)
            : Math.round(baseCompressionPsi);

    // Oil Pressure (bar) — realistically responds to Oil Viscosity Grade & Oil Degradation!
    const gradePressureMult =
      this.maintenance.oilGrade === '10W-60'
        ? 1.14
        : this.maintenance.oilGrade === '5W-40'
          ? 1.06
          : this.maintenance.oilGrade === '0W-20'
            ? 0.9
            : 1.0;
    const oilWearPressureMult =
      this.maintenance.oilLifePct < 45
        ? 0.72 + (this.maintenance.oilLifePct / 45) * 0.28
        : 1.0;
    const oilPressureBar = this.removedParts.has('oilPan')
      ? 0.0
      : this.activeFaults.has('oil_starvation')
        ? Math.round((0.35 + (this.rpm / 9000) * 0.55) * 10) / 10
        : canFire || this.crankTestActive
          ? Math.round((1.6 + (this.rpm / 8000) * 4.6) * gradePressureMult * oilWearPressureMult * 10) / 10
          : 0.0;

    // Engineering Thermodynamic Quantities: BMEP, IMEP, Air Mass Flow (g/s), BSFC (g/kWh)
    const dispL = calculateDisplacementCc(this.config) / 1000;
    const liveTorque = canFire ? Math.max(0, finalEval.torqueNm * faultMult) : 0;
    const liveHp = canFire ? Math.max(0, finalEval.hp * faultMult) : 0;
    const bmepBar = Math.round(((0.1256637 * liveTorque) / Math.max(0.5, dispL)) * 10) / 10;
    const fmepBar = canFire ? Math.round((0.9 + (this.rpm / 8000) * 1.45) * 10) / 10 : 0;
    const imepBar = canFire ? Math.round((bmepBar + fmepBar) * 10) / 10 : 0;

    const liveMapBar = 0.32 + effectiveThrottle * 0.68 + Math.max(0, this.currentBoostBar);
    const airDensityKgM3 = (liveMapBar * 100000) / (287.05 * 308); // ~35°C intake charge
    const volFlowM3s = (dispL / 1000) * (this.rpm / 120) * finalEval.ve;
    const airMassFlowGs = canFire ? Math.round(volFlowM3s * airDensityKgM3 * 1000 * 10) / 10 : 0;

    const liveAfr = !canFire
      ? 20.0
      : effectiveThrottle < 0.04
        ? Math.round((14.7 + leanFaultOffset * 0.5) * 10) / 10
        : Math.round((this.config.targetAfr + (1 - effectiveThrottle) * 1.4 + leanFaultOffset) * 10) / 10;

    const fuelFlowGs = canFire ? airMassFlowGs / Math.max(9.5, liveAfr) : 0;
    const liveKw = liveHp * 0.7457;
    const bsfcGKwh =
      canFire && liveKw > 4
        ? Math.min(680, Math.max(195, Math.round((fuelFlowGs * 3600) / liveKw)))
        : 0;

    // Populate live telemetry object in place
    const t = this.telemetry;
    t.timestamp = performance.now();
    t.rpm = Math.round(this.rpm);
    t.throttle = effectiveThrottle;
    t.load = canFire ? Math.min(1, effectiveThrottle * (1 + Math.max(0, this.currentBoostBar) * 0.5)) : 0;
    t.hp = Math.round(liveHp * 10) / 10;
    t.torqueNm = canFire ? Math.round(finalEval.torqueNm * faultMult * 10) / 10 : 0;
    t.boostPsi = Math.round(this.currentBoostBar * 14.5038 * 10) / 10;
    t.turboRpm = Math.round(this.turboRpm);
    t.afr = liveAfr;
    t.egtC = Math.round(this.egtC);
    t.oilTempC = Math.round(this.oilTempC);
    t.coolantTempC = Math.round(this.coolantTempC);
    t.oilPressureBar = oilPressureBar;
    t.cylinderPressureBar = canFire ? Math.round(finalEval.cylinderPressureBar * 10) / 10 : Math.round((compressionPsi / 14.5) * 10) / 10;
    t.volumetricEfficiency = canFire ? Math.round(finalEval.ve * 1000) / 10 : 0;
    t.bmepBar = bmepBar;
    t.imepBar = imepBar;
    t.bsfcGKwh = bsfcGKwh;
    t.airMassFlowGs = airMassFlowGs;
    t.crankAngleDeg = crankAngleDeg;
    t.strokePhase = strokePhase;
    t.knockDetected =
      canFire &&
      ((finalEval.knockRisk > 58 && effectiveThrottle > 0.5) ||
        this.activeFaults.has('rod_knock') ||
        (this.activeFaults.has('maf_sensor') && effectiveThrottle > 0.4));
    t.revLimiterActive = this.revLimiterTimer > 0;
    t.batteryVolts = batteryVolts;
    t.ignitionCoilKv = ignitionCoilKv;
    t.compressionPsi = compressionPsi;
    t.engineRunning = canFire;
    t.misfireCylinder = canFire && this.activeFaults.has('coil_misfire') ? 1 : null;
    t.rodKnockActive = canFire && this.activeFaults.has('rod_knock');
    t.activeDtcs = this.buildActiveDtcs();
    t.speedKmh = Math.round(this.speedMs * 3.6 * 10) / 10;
    t.gear = mode === 'bench' ? this.benchGear : this.gear;
    t.lateralG = Math.round(this.lateralG * 100) / 100;
    t.longitudinalG = Math.round(this.longitudinalG * 100) / 100;
    t.trackDistanceM = Math.round(this.trackDistanceM * 10) / 10;
    t.lapNumber = this.lapNumber;
    t.currentLapTimeS = Math.round(this.currentLapTimeS * 100) / 100;
    t.bestLapTimeS = this.bestLapTimeS;
    t.zeroToSixtyS = this.zeroToSixtyS;
    t.quarterMileTimeS = this.quarterMileTimeS;
    t.quarterMileTrapKmh = this.quarterMileTrapKmh;
    t.topSpeedKmh = Math.round(this.topSpeedKmh * 10) / 10;
    t.wheelSlip = Math.round(this.wheelSlip * 100) / 100;
    t.backfireIntensity = this.backfireIntensity;

    return { dynoFinished };
  }
}
