import {
  ComputedEngineSpecs,
  DiagnosticLabCase,
  DynoDataPoint,
  EngineConfig,
  EngineFaultId,
  FourStrokePhase,
  LiveTelemetryFrame,
  PvCyclePoint,
  UnitSystem,
} from '../types/engine';
import { getCylinderCount } from './enginePhysics';

/**
 * Higher-learning / ASE L1 guided diagnostic laboratory cases.
 * Designed for automotive engineering lectures, student practicals, and powertrain labs.
 */
export const ASE_LAB_CASES: DiagnosticLabCase[] = [
  {
    id: 'lab-01-ignition',
    code: 'LAB 101',
    title: 'Cylinder #2 Secondary Ignition Misfire',
    engineCode: '2JZ-GTE',
    objective:
      'Diagnose an open-secondary coil-on-plug failure using OBD-II freeze frames, secondary kV probe, and 3D combustion cutaway observation.',
    procedure:
      '1) Observe missing combustion flash on Cylinder #2. 2) Read OBD-II DTC P0302. 3) Select Ignition Coil Packs and verify secondary resistance fault before replacing.',
    faults: ['coil_misfire'],
    focusPart: 'ignitionCoils',
    targetCutaway: 0.34,
  },
  {
    id: 'lab-02-charging',
    code: 'LAB 204',
    title: 'Alternator Rectifier Diode Failure & Ignition Sag',
    engineCode: 'S58B30T0',
    objective:
      'Evaluate how an open rectifier diode reduces bus voltage below 12.6 V, induces AC ripple, and degrades coil dwell energy under load.',
    procedure:
      '1) Monitor Bus Voltage dropping to 11.4 V while running. 2) Probe Alternator B+ terminal for AC ripple. 3) Disassemble or replace the alternator assembly to restore 14.2 V.',
    faults: ['alternator_diode'],
    focusPart: 'alternator',
    targetCutaway: 0.65,
  },
  {
    id: 'lab-03-compression',
    code: 'LAB 308',
    title: 'Piston Ring Blow-By & Compression Leak-Down',
    engineCode: 'F136 F',
    objective:
      'Correlate mechanical compression loss with P-V indicator diagram pressure drop, reduced BMEP, and cylinder leak-down percentage.',
    procedure:
      '1) Inspect Compression Gauge (<115 PSI) & P-V Diagram peak pressure drop. 2) Strip Top-End to expose piston rings. 3) Repair rotating assembly and verify restored BMEP.',
    faults: ['worn_rings'],
    focusPart: 'pistonsRods',
    targetCutaway: 0.24,
  },
  {
    id: 'lab-04-induction',
    code: 'LAB 412',
    title: 'Charge-Pipe Boost Leak & Over-Fueling Diagnosis',
    engineCode: 'VR38DETT',
    objective:
      'Analyze forced-induction air-mass discrepancy when pressurized charge air escapes post-MAF, causing rich AFR and turbocharger overspeed.',
    procedure:
      '1) Compare Target Boost vs. live MAP under WOT. 2) Inspect OBD-II P0299 Underboost and Intake Charge System probe. 3) Reseal charge coupling and verify Dyno Pull.',
    faults: ['boost_leak'],
    focusPart: 'intakeSystem',
    targetCutaway: 0.55,
  },
];

/**
 * Computes 144 crank-angle samples (0°..720° CA) for a physically grounded
 * 4-stroke Otto P-V Indicator Diagram and P-theta cylinder pressure trace.
 *
 * Conventions:
 *  0° - 180° CA   : Power / Expansion stroke (TDC firing at 0° to BDC at 180°)
 *  180° - 360° CA : Exhaust stroke (BDC 180° to TDC overlap at 360°)
 *  360° - 540° CA : Intake stroke (TDC 360° to BDC at 540°)
 *  540° - 720° CA : Compression stroke (BDC 540° to TDC firing at 720° / 0°)
 */
export function generatePvCycleCurve(
  config: EngineConfig,
  telemetry: LiveTelemetryFrame,
  activeFaults: EngineFaultId[],
): PvCyclePoint[] {
  const cr = Math.max(7.5, config.compressionRatio);
  const boreCm = config.boreMm / 10;
  const strokeCm = config.strokeMm / 10;
  const sweptCc = Math.PI * Math.pow(boreCm / 2, 2) * strokeCm;
  const clearanceCc = sweptCc / (cr - 1);
  const rodRatio = 3.45; // L / r typical connecting rod ratio

  // Intake manifold absolute pressure (bar)
  const boostBar = Math.max(0, telemetry.boostPsi / 14.5038);
  const intakeMapBar = telemetry.engineRunning
    ? Math.max(0.32, 0.34 + telemetry.throttle * 0.66 + boostBar)
    : 0.96;

  // Exhaust backpressure (bar)
  const exhaustBackpressureBar = telemetry.engineRunning
    ? 1.05 + boostBar * 0.38 + (telemetry.rpm / 10000) * 0.25
    : 1.01;

  // Compression degradation from mechanical faults
  const ringLeakFactor = activeFaults.includes('worn_rings')
    ? 0.66
    : activeFaults.includes('head_gasket')
      ? 0.75
      : 1.0;

  const gammaComp = 1.32;
  const gammaExp = 1.27;
  const isFiring = telemetry.engineRunning && telemetry.misfireCylinder !== 0;

  // Peak combustion pressure rise via Wiebe heat-release scaling
  const afrFactor = Math.max(0.75, 1 - Math.pow(telemetry.afr - 12.6, 2) * 0.025);
  const qHeatBar = isFiring
    ? intakeMapBar * cr * (2.6 + telemetry.throttle * 3.1) * afrFactor * ringLeakFactor
    : 0;

  const sparkStartDeg = 720 - (14 + config.ignitionAdvanceDeg); // e.g. 702 deg CA (18 deg BTDC)
  const burnDurationDeg = 54;

  const points: PvCyclePoint[] = [];
  const stepDeg = 5;

  for (let theta = 0; theta <= 720; theta += stepDeg) {
    const rad = (theta * Math.PI) / 180;
    // Exact slider-crank dimensionless piston displacement s(theta) in [0, 1]
    const sinT = Math.sin(rad);
    const cosT = Math.cos(rad);
    const pistonDropFrac =
      0.5 * (1 - cosT + rodRatio - Math.sqrt(Math.max(0.01, rodRatio * rodRatio - sinT * sinT)));

    const volumeCc = clearanceCc + sweptCc * pistonDropFrac;
    const volumeRatio = volumeCc / clearanceCc; // 1.0 at TDC, CR at BDC

    let phase: FourStrokePhase;
    if (theta < 180) {
      phase = 'Combustion';
    } else if (theta < 360) {
      phase = 'Exhaust';
    } else if (theta < 540) {
      phase = 'Intake';
    } else {
      phase = 'Compression';
    }

    // Pure motoring pressure (no combustion)
    let motoringBar = intakeMapBar;
    if (theta >= 360 && theta < 540) {
      // Intake stroke
      const t = (theta - 360) / 180;
      motoringBar = exhaustBackpressureBar * Math.exp(-t * 8) + intakeMapBar * (1 - Math.exp(-t * 8));
    } else if (theta >= 540) {
      // Compression stroke: P = P_in * (V_bdc / V)^gamma
      const vRatioFromBdc = (clearanceCc + sweptCc) / volumeCc;
      motoringBar = intakeMapBar * Math.pow(vRatioFromBdc, gammaComp) * ringLeakFactor;
    } else if (theta < 180) {
      // Expansion (motoring)
      const vRatioFromBdc = (clearanceCc + sweptCc) / volumeCc;
      motoringBar = intakeMapBar * Math.pow(vRatioFromBdc, gammaExp) * ringLeakFactor;
    } else {
      // Exhaust stroke
      const t = (theta - 180) / 180;
      motoringBar = exhaustBackpressureBar + 0.14 * Math.sin(t * Math.PI);
    }

    // Wiebe fraction burned xb(theta)
    let xb = 0;
    let deltaFromSpark = theta - sparkStartDeg;
    if (theta < 180) {
      deltaFromSpark = theta + (720 - sparkStartDeg);
    }
    if (deltaFromSpark > 0 && deltaFromSpark < 190 && (theta >= sparkStartDeg || theta < 180)) {
      const tau = Math.min(1, deltaFromSpark / burnDurationDeg);
      xb = 1 - Math.exp(-5.0 * Math.pow(tau, 3.0));
    }

    let pressureBar = motoringBar;
    if (isFiring && (theta >= sparkStartDeg || theta < 180)) {
      // Pressure boost decays with cylinder expansion volume ratio
      const expansionScale = Math.pow(1 / volumeRatio, 1.18);
      // Blowdown near EVO (~155 deg CA)
      const blowdown = theta > 152 && theta < 180 ? Math.max(0.15, 1 - (theta - 152) / 30) : 1;
      pressureBar = motoringBar + qHeatBar * xb * expansionScale * blowdown;
    }

    points.push({
      thetaDeg: theta,
      volumeRatio: Math.round(volumeRatio * 1000) / 1000,
      volumeCc: Math.round(volumeCc * 10) / 10,
      pressureBar: Math.round(Math.max(0.25, pressureBar) * 100) / 100,
      motoringBar: Math.round(Math.max(0.25, motoringBar) * 100) / 100,
      phase,
    });
  }

  return points;
}

// ---------- Dual Engineering Unit Formatters (SI Metric vs SAE Imperial) ----------

export function formatPower(hp: number, unit: UnitSystem): { value: string; unit: string } {
  if (unit === 'SI') {
    return { value: Math.round(hp * 0.7457).toString(), unit: 'kW' };
  }
  return { value: Math.round(hp).toString(), unit: 'HP' };
}

export function formatTorque(nm: number, unit: UnitSystem): { value: string; unit: string } {
  if (unit === 'SI') {
    return { value: Math.round(Math.max(0, nm)).toString(), unit: 'Nm' };
  }
  return { value: Math.round(Math.max(0, nm) * 0.737562).toString(), unit: 'lb-ft' };
}

export function formatPressureFromPsi(psi: number, unit: UnitSystem): { value: string; unit: string } {
  if (unit === 'SI') {
    return { value: (psi / 14.5038).toFixed(2), unit: 'bar' };
  }
  return { value: psi.toFixed(1), unit: 'PSI' };
}

export function formatPressureFromBar(bar: number, unit: UnitSystem): { value: string; unit: string } {
  if (unit === 'SI') {
    return { value: bar.toFixed(1), unit: 'bar' };
  }
  return { value: (bar * 14.5038).toFixed(1), unit: 'PSI' };
}

export function formatTemp(celsius: number, unit: UnitSystem): { value: string; unit: string } {
  if (unit === 'SI') {
    return { value: Math.round(celsius).toString(), unit: '°C' };
  }
  return { value: Math.round(celsius * 1.8 + 32).toString(), unit: '°F' };
}

export function formatSpeed(kmh: number, unit: UnitSystem): { value: string; unit: string } {
  if (unit === 'SI') {
    return { value: Math.round(kmh).toString(), unit: 'km/h' };
  }
  return { value: Math.round(kmh * 0.621371).toString(), unit: 'mph' };
}

export function formatMass(kg: number, unit: UnitSystem): { value: string; unit: string } {
  if (unit === 'SI') {
    return { value: Math.round(kg).toString(), unit: 'kg' };
  }
  return { value: Math.round(kg * 2.20462).toString(), unit: 'lb' };
}

export function formatPistonSpeed(ms: number, unit: UnitSystem): { value: string; unit: string } {
  if (unit === 'SI') {
    return { value: ms.toFixed(1), unit: 'm/s' };
  }
  return { value: Math.round(ms * 196.85).toString(), unit: 'ft/min' };
}

/**
 * Generates and downloads a print-ready SAE-standard HTML Engineering Lab Report
 * for classroom submission, lecture handouts, or dynamometer calibration records.
 */
export function downloadEngineeringLabReport(
  config: EngineConfig,
  specs: ComputedEngineSpecs,
  telemetry: LiveTelemetryFrame,
  dynoCurve: DynoDataPoint[],
  unit: UnitSystem,
): void {
  const peakPower = formatPower(specs.peakHp, unit);
  const peakTorque = formatTorque(specs.peakTorqueNm, unit);
  const pistonSpd = formatPistonSpeed(specs.meanPistonSpeedAtRedlineMs, unit);
  const engMass = formatMass(specs.engineWeightKg, unit);
  const nowStr = new Date().toLocaleString();
  const titleLabel = config.brand
    ? `${config.brand} ${config.vehicleModel ?? ''} (${config.engineCode ?? config.layout})`
    : config.name;

  const sampleRows = dynoCurve
    .filter((_, idx) => idx % 2 === 0 || idx === dynoCurve.length - 1)
    .map((pt) => {
      const pwr = formatPower(pt.hp, unit);
      const tq = formatTorque(pt.torqueNm, unit);
      const bst = formatPressureFromPsi(pt.boostPsi, unit);
      const egt = formatTemp(pt.egtC, unit);
      return `<tr>
        <td>${pt.rpm}</td>
        <td>${pwr.value} ${pwr.unit}</td>
        <td>${tq.value} ${tq.unit}</td>
        <td>${bst.value} ${bst.unit}</td>
        <td>${pt.volumetricEfficiency.toFixed(1)}%</td>
        <td>${pt.afr.toFixed(1)}:1</td>
        <td>${egt.value} ${egt.unit}</td>
      </tr>`;
    })
    .join('\n');

  const dtcSection =
    telemetry.activeDtcs.length === 0
      ? '<p class="ok">No active OBD-II Diagnostic Trouble Codes recorded. All monitored circuits nominal.</p>'
      : `<ul>${telemetry.activeDtcs
          .map((d) => `<li><strong>${d.code}</strong> [${d.category} / ${d.severity}] — ${d.title}</li>`)
          .join('')}</ul>`;

  const html = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8" />
<title>Powertrain Laboratory Test Report — ${titleLabel}</title>
<style>
  body { font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif; color: #0f172a; margin: 36px auto; max-width: 920px; line-height: 1.5; }
  header { border-bottom: 2px solid #0f172a; padding-bottom: 12px; margin-bottom: 20px; display: flex; justify-content: space-between; align-items: baseline; }
  h1 { font-size: 20px; margin: 0; }
  .meta { font-size: 12px; color: #475569; font-family: ui-monospace, SFMono-Regular, monospace; }
  h2 { font-size: 14px; text-transform: uppercase; letter-spacing: 0.06em; color: #334155; border-bottom: 1px solid #cbd5e1; padding-bottom: 4px; margin-top: 24px; }
  .grid { display: grid; grid-template-columns: repeat(4, 1fr); gap: 12px; margin-top: 12px; }
  .cell { border: 1px solid #cbd5e1; padding: 10px 12px; border-radius: 4px; }
  .cell .lbl { font-size: 11px; color: #64748b; }
  .cell .val { font-size: 16px; font-weight: 700; font-family: ui-monospace, SFMono-Regular, monospace; margin-top: 2px; }
  table { width: 100%; border-collapse: collapse; margin-top: 10px; font-size: 12px; font-family: ui-monospace, SFMono-Regular, monospace; }
  th, td { border: 1px solid #cbd5e1; padding: 6px 8px; text-align: right; }
  th { background: #f1f5f9; font-weight: 600; }
  .ok { color: #047857; font-size: 13px; }
  footer { margin-top: 32px; font-size: 11px; color: #64748b; border-top: 1px solid #e2e8f0; padding-top: 10px; display: flex; justify-content: space-between; }
</style>
</head>
<body>
  <header>
    <div>
      <h1>SAE J1349 Powertrain Dynamometer &amp; Thermodynamics Lab Report</h1>
      <div class="meta">Unit Under Test: ${titleLabel} · Architecture: ${config.layout} ${config.aspiration}</div>
    </div>
    <div class="meta">Recorded: ${nowStr} · Units: ${unit}</div>
  </header>

  <h2>1. Mechanical Geometry &amp; Thermodynamic Summary</h2>
  <div class="grid">
    <div class="cell"><div class="lbl">Displacement</div><div class="val">${specs.displacementLiters.toFixed(2)} L (${specs.displacementCc} cc)</div></div>
    <div class="cell"><div class="lbl">Bore × Stroke (Ratio)</div><div class="val">${config.boreMm} × ${config.strokeMm} mm (${specs.boreStrokeRatio.toFixed(2)})</div></div>
    <div class="cell"><div class="lbl">Compression Ratio</div><div class="val">${config.compressionRatio.toFixed(1)} : 1</div></div>
    <div class="cell"><div class="lbl">Peak Output</div><div class="val">${peakPower.value} ${peakPower.unit} @ ${specs.peakHpRpm}</div></div>
    <div class="cell"><div class="lbl">Peak Torque</div><div class="val">${peakTorque.value} ${peakTorque.unit} @ ${specs.peakTorqueRpm}</div></div>
    <div class="cell"><div class="lbl">Peak BMEP</div><div class="val">${specs.peakBmepBar.toFixed(1)} bar</div></div>
    <div class="cell"><div class="lbl">Ideal / Brake Thermal Eff.</div><div class="val">${specs.idealOttoEffPct.toFixed(1)}% / ${specs.thermalEfficiencyPct.toFixed(1)}%</div></div>
    <div class="cell"><div class="lbl">Mean Piston Speed @ Redline</div><div class="val">${pistonSpd.value} ${pistonSpd.unit}</div></div>
    <div class="cell"><div class="lbl">Specific Output</div><div class="val">${specs.specificHpPerLiter} HP/L · ${specs.specificTorqueNmPerLiter} Nm/L</div></div>
    <div class="cell"><div class="lbl">Live BSFC / Air Mass</div><div class="val">${telemetry.bsfcGKwh} g/kWh · ${telemetry.airMassFlowGs.toFixed(1)} g/s</div></div>
    <div class="cell"><div class="lbl">SAE J1349 Correction</div><div class="val">CF ${specs.saeCorrectionFactor.toFixed(3)} (25°C / 99 kPa)</div></div>
    <div class="cell"><div class="lbl">Engine Dry Mass</div><div class="val">${engMass.value} ${engMass.unit}</div></div>
  </div>

  <h2>2. Dynamometer Sweep Table (WOT Corrected)</h2>
  <table>
    <thead>
      <tr>
        <th>RPM</th><th>Power</th><th>Torque</th><th>Boost</th><th>Vol. Eff.</th><th>AFR</th><th>EGT</th>
      </tr>
    </thead>
    <tbody>
      ${sampleRows}
    </tbody>
  </table>

  <h2>3. OBD-II &amp; Bench Diagnostic Inspection</h2>
  ${dtcSection}

  <footer>
    <span>Kinetix Powertrain Engineering Laboratory</span>
    <span>Standard Reference: SAE J1349 / Otto 4-Stroke Thermodynamic Model</span>
  </footer>
</body>
</html>`;

  const blob = new Blob([html], { type: 'text/html;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  const safeName = config.name.toLowerCase().replace(/[^a-z0-9]+/g, '-');
  a.href = url;
  a.download = `${safeName}-lab-report.html`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}
