import {
  EngineConfig,
  LiveTelemetryFrame,
  TuningProfileFile,
} from '../types/engine';
import { computeEngineSpecs, generateDynoCurve } from './enginePhysics';

const STORAGE_KEY = 'kinetix_dyno_saved_profiles_v1';

export function loadSavedProfiles(): EngineConfig[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter((item): item is EngineConfig => Boolean(item && item.id && item.layout));
  } catch {
    return [];
  }
}

export function saveProfileToStorage(config: EngineConfig): EngineConfig[] {
  const existing = loadSavedProfiles();
  const next = [config, ...existing.filter((p) => p.id !== config.id)].slice(0, 20);
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
  } catch {
    // Ignore storage quota issues
  }
  return next;
}

export function deleteProfileFromStorage(id: string): EngineConfig[] {
  const existing = loadSavedProfiles();
  const next = existing.filter((p) => p.id !== id);
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
  } catch {
    // Ignore storage errors
  }
  return next;
}

export function buildExportableProfile(config: EngineConfig): TuningProfileFile {
  return {
    schemaVersion: '1.0',
    exportedAt: new Date().toISOString(),
    config,
    specs: computeEngineSpecs(config),
    dynoCurve: generateDynoCurve(config),
  };
}

export function downloadJsonFile(filename: string, data: unknown): void {
  const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

export function downloadTelemetryCsv(frames: LiveTelemetryFrame[], profileName: string): void {
  const headers = [
    'timestamp_ms',
    'rpm',
    'throttle_pct',
    'hp',
    'torque_nm',
    'boost_psi',
    'afr',
    'egt_c',
    'oil_temp_c',
    'coolant_temp_c',
    'oil_pressure_bar',
    'cyl_pressure_bar',
    've_pct',
    'speed_kmh',
    'gear',
    'long_g',
    'lat_g',
    'battery_v',
    'ignition_kv',
    'compression_psi',
    'bmep_bar',
    'imep_bar',
    'bsfc_gkwh',
    'air_mass_gs',
    'crank_deg',
  ];
  const rows = frames.map((f) =>
    [
      Math.round(f.timestamp),
      f.rpm,
      Math.round(f.throttle * 100),
      f.hp,
      f.torqueNm,
      f.boostPsi,
      f.afr,
      f.egtC,
      f.oilTempC,
      f.coolantTempC,
      f.oilPressureBar,
      f.cylinderPressureBar,
      f.volumetricEfficiency,
      f.speedKmh,
      f.gear,
      f.longitudinalG,
      f.lateralG,
      f.batteryVolts,
      f.ignitionCoilKv,
      f.compressionPsi,
      f.bmepBar,
      f.imepBar,
      f.bsfcGKwh,
      f.airMassFlowGs,
      f.crankAngleDeg,
    ].join(','),
  );
  const csv = [headers.join(','), ...rows].join('\n');
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const safeName = profileName.toLowerCase().replace(/[^a-z0-9]+/g, '-');
  const a = document.createElement('a');
  a.href = url;
  a.download = `${safeName}-telemetry.csv`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

export function parseImportedProfile(jsonText: string): EngineConfig | null {
  try {
    const parsed = JSON.parse(jsonText);
    const cfg = parsed?.config ?? parsed;
    if (
      !cfg ||
      typeof cfg.boreMm !== 'number' ||
      typeof cfg.strokeMm !== 'number' ||
      !['I4', 'I6', 'V6', 'V8'].includes(cfg.layout)
    ) {
      return null;
    }
    return {
      id: `imported-${Date.now()}`,
      name: typeof cfg.name === 'string' && cfg.name.trim() ? cfg.name.trim() : 'Imported Profile',
      brand: typeof cfg.brand === 'string' ? cfg.brand : undefined,
      vehicleModel: typeof cfg.vehicleModel === 'string' ? cfg.vehicleModel : undefined,
      engineCode: typeof cfg.engineCode === 'string' ? cfg.engineCode : undefined,
      layout: cfg.layout,
      boreMm: Math.min(104, Math.max(74, cfg.boreMm)),
      strokeMm: Math.min(98, Math.max(68, cfg.strokeMm)),
      compressionRatio: Math.min(13.5, Math.max(8.5, Number(cfg.compressionRatio) || 10.5)),
      aspiration: ['NA', 'Turbo', 'TwinTurbo', 'Supercharger'].includes(cfg.aspiration)
        ? cfg.aspiration
        : 'NA',
      targetBoostBar: Math.min(2.4, Math.max(0, Number(cfg.targetBoostBar) || 0)),
      camProfile: ['Street', 'Sport', 'Race'].includes(cfg.camProfile) ? cfg.camProfile : 'Sport',
      internals: ['Cast', 'Forged', 'Titanium'].includes(cfg.internals) ? cfg.internals : 'Forged',
      exhaust: ['CastManifold', 'Tubular421', 'TitaniumEqual'].includes(cfg.exhaust)
        ? cfg.exhaust
        : 'Tubular421',
      blockFinish: ['Aluminum', 'Crimson', 'Gunmetal', 'Gold', 'Carbon'].includes(cfg.blockFinish)
        ? cfg.blockFinish
        : 'Aluminum',
      targetAfr: Math.min(15.2, Math.max(11.2, Number(cfg.targetAfr) || 12.6)),
      ignitionAdvanceDeg: Math.min(12, Math.max(-6, Number(cfg.ignitionAdvanceDeg) || 2)),
      revLimiterRpm: Math.min(10500, Math.max(5500, Number(cfg.revLimiterRpm) || 8000)),
      transmission: ['6-Speed Sequential', '7-Speed DCT', '5-Speed Drag'].includes(cfg.transmission)
        ? cfg.transmission
        : '7-Speed DCT',
      finalDrive: Math.min(4.7, Math.max(2.9, Number(cfg.finalDrive) || 3.7)),
      chassis: ['Track Lightweight', 'GT Coupe', 'Street Muscle'].includes(cfg.chassis)
        ? cfg.chassis
        : 'GT Coupe',
    };
  } catch {
    return null;
  }
}
