import React, { useRef, useState } from 'react';
import { Download, FileText, Trash2, Upload, X } from 'lucide-react';
import { formatPower, formatTorque } from '../simulation/engineeringMath';
import { computeEngineSpecs } from '../simulation/enginePhysics';
import { OEM_ENGINE_CATALOG } from '../simulation/oemEngines';
import {
  buildExportableProfile,
  downloadJsonFile,
  parseImportedProfile,
} from '../simulation/profiles';
import { EngineConfig, UnitSystem } from '../types/engine';

interface ProfileModalProps {
  isOpen: boolean;
  currentConfig: EngineConfig;
  savedProfiles: EngineConfig[];
  unitSystem: UnitSystem;
  onClose: () => void;
  onLoadConfig: (config: EngineConfig) => void;
  onSaveCurrent: (name: string) => void;
  onDeleteSaved: (id: string) => void;
  onExportLabReport: () => void;
}

export const ProfileModal: React.FC<ProfileModalProps> = ({
  isOpen,
  currentConfig,
  savedProfiles,
  unitSystem,
  onClose,
  onLoadConfig,
  onSaveCurrent,
  onDeleteSaved,
  onExportLabReport,
}) => {
  const [profileName, setProfileName] = useState(currentConfig.name);
  const [importError, setImportError] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  if (!isOpen) return null;

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = profileName.trim() || currentConfig.name;
    onSaveCurrent(trimmed);
  };

  const handleExportJson = () => {
    const payload = buildExportableProfile({
      ...currentConfig,
      name: profileName.trim() || currentConfig.name,
    });
    const safeName = payload.config.name.toLowerCase().replace(/[^a-z0-9]+/g, '-');
    downloadJsonFile(`${safeName}-tune.json`, payload);
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const parsed = parseImportedProfile(String(reader.result ?? ''));
      if (!parsed) {
        setImportError('Invalid tuning profile JSON. Please select a Kinetix Dyno profile file.');
        return;
      }
      setImportError(null);
      setProfileName(parsed.name);
      onLoadConfig(parsed);
      onClose();
    };
    reader.readAsText(file);
    e.target.value = '';
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/70 p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="profile-modal-title"
    >
      <div className="w-full max-w-2xl bg-white dark:bg-[#11151d] border border-slate-200 dark:border-white/12 rounded-lg shadow-2xl overflow-hidden">
        <div className="flex items-center justify-between px-5 py-3.5 border-b border-slate-200 dark:border-white/10">
          <h2
            id="profile-modal-title"
            className="font-display text-base font-semibold text-slate-900 dark:text-slate-100"
          >
            Engineering Profiles, OEM Catalog &amp; Lab Reports
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close profiles dialog"
            className="p-1.5 text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100 rounded transition-colors cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 space-y-5 max-h-[75vh] overflow-y-auto dock-scroll">
          {/* Save / Export / Import Current Tune */}
          <form onSubmit={handleSave} className="space-y-3">
            <label className="block text-xs text-slate-600 dark:text-slate-400">
              Active Calibration / Profile Name
            </label>
            <div className="flex flex-wrap items-center gap-2">
              <input
                type="text"
                value={profileName}
                onChange={(e) => setProfileName(e.target.value)}
                placeholder="e.g. 2JZ-GTE Lab Calibration"
                className="flex-1 min-w-[180px] px-3 py-2 text-sm bg-slate-50 dark:bg-[#0b0e14] border border-slate-300 dark:border-white/12 rounded text-slate-900 dark:text-slate-100 focus:outline-none focus:border-blue-600 dark:focus:border-amber-500"
              />
              <button
                type="submit"
                className="px-3.5 py-2 text-xs font-semibold text-white dark:text-slate-950 bg-blue-600 hover:bg-blue-500 dark:bg-amber-500 dark:hover:bg-amber-400 rounded transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                Save Local
              </button>
              <button
                type="button"
                onClick={handleExportJson}
                className="flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 bg-slate-100 hover:bg-slate-200 dark:bg-[#1b202b] dark:hover:bg-[#242b3a] border border-slate-300 dark:border-white/10 rounded transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" />
                JSON
              </button>
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 bg-slate-100 hover:bg-slate-200 dark:bg-[#1b202b] dark:hover:bg-[#242b3a] border border-slate-300 dark:border-white/10 rounded transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Upload className="w-3.5 h-3.5" />
                Import
              </button>
              <button
                type="button"
                onClick={onExportLabReport}
                className="flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-blue-700 dark:text-amber-300 bg-blue-50 hover:bg-blue-100 dark:bg-amber-500/15 dark:hover:bg-amber-500/25 border border-blue-200 dark:border-amber-500/35 rounded transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <FileText className="w-3.5 h-3.5" />
                SAE Report
              </button>
              <input
                ref={fileInputRef}
                type="file"
                accept=".json,application/json"
                className="hidden"
                onChange={handleFileChange}
              />
            </div>
            {importError && <p className="text-xs text-rose-600 dark:text-rose-400">{importError}</p>}
          </form>

          {/* Saved Local Profiles */}
          <div className="pt-4 border-t border-slate-200 dark:border-white/10">
            <div className="flex items-center justify-between mb-2.5">
              <h3 className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                Saved Custom Calibrations
              </h3>
              <span className="text-xs text-slate-500 font-mono-num">{savedProfiles.length} saved</span>
            </div>
            {savedProfiles.length === 0 ? (
              <p className="text-xs text-slate-500 py-2">
                No custom calibrations saved yet. Save your active build above or export it as JSON.
              </p>
            ) : (
              <div className="divide-y divide-slate-200 dark:divide-white/8 border border-slate-200 dark:border-white/8 rounded bg-slate-50 dark:bg-[#0c0f15]">
                {savedProfiles.map((p) => {
                  const s = computeEngineSpecs(p);
                  const pwr = formatPower(s.peakHp, unitSystem);
                  const tq = formatTorque(s.peakTorqueNm, unitSystem);
                  return (
                    <div key={p.id} className="flex items-center justify-between gap-3 px-3.5 py-2.5">
                      <div className="min-w-0">
                        <div className="text-sm font-medium text-slate-900 dark:text-slate-100 truncate">
                          {p.name}
                        </div>
                        <div className="text-xs text-slate-500 dark:text-slate-400 font-mono-num">
                          {s.displacementLiters.toFixed(1)}L {p.layout} · {p.aspiration} · {pwr.value} {pwr.unit} · {tq.value} {tq.unit}
                        </div>
                      </div>
                      <div className="flex items-center gap-2 shrink-0">
                        <button
                          type="button"
                          onClick={() => {
                            onLoadConfig(p);
                            onClose();
                          }}
                          className="px-3 py-1.5 text-xs font-medium text-slate-800 dark:text-slate-100 bg-white dark:bg-[#1e2430] border border-slate-300 dark:border-transparent hover:bg-blue-600 hover:text-white dark:hover:bg-amber-500 dark:hover:text-slate-950 rounded transition-colors cursor-pointer"
                        >
                          Load
                        </button>
                        <button
                          type="button"
                          onClick={() => onDeleteSaved(p.id)}
                          aria-label={`Delete ${p.name}`}
                          className="p-1.5 text-slate-400 hover:text-rose-600 dark:hover:text-rose-400 rounded transition-colors cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* OEM Production Engines */}
          <div className="pt-4 border-t border-slate-200 dark:border-white/10">
            <h3 className="text-xs font-semibold text-slate-700 dark:text-slate-300 mb-2.5">
              OEM Production Car Engines
            </h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              {OEM_ENGINE_CATALOG.map((entry) => {
                const preset = entry.config;
                const s = computeEngineSpecs(preset);
                const pwr = formatPower(s.peakHp, unitSystem);
                const tq = formatTorque(s.peakTorqueNm, unitSystem);
                const isActive =
                  preset.engineCode === currentConfig.engineCode &&
                  preset.layout === currentConfig.layout;
                return (
                  <button
                    key={preset.id}
                    type="button"
                    onClick={() => {
                      onLoadConfig({ ...preset });
                      onClose();
                    }}
                    className={`text-left p-3 rounded border transition-colors cursor-pointer ${
                      isActive
                        ? 'bg-blue-50 border-blue-600 dark:bg-[#1a1f2b] dark:border-amber-500/70'
                        : 'bg-slate-50 dark:bg-[#0c0f15] border-slate-200 dark:border-white/10 hover:border-slate-400 dark:hover:border-white/25'
                    }`}
                  >
                    <div className="text-[11px] text-slate-500 dark:text-slate-400">
                      {entry.brand} · {entry.model} · {entry.years}
                    </div>
                    <div className="text-sm font-semibold text-slate-900 dark:text-slate-100 truncate mt-0.5">
                      {entry.engineCode} ({s.displacementLiters.toFixed(1)}L {preset.layout} {preset.aspiration})
                    </div>
                    <div className="text-xs text-blue-700 dark:text-amber-400 font-mono-num mt-1">
                      {pwr.value} {pwr.unit} · {tq.value} {tq.unit} · BMEP {s.peakBmepBar.toFixed(1)} bar
                    </div>
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
