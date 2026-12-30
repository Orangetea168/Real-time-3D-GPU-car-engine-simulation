import React, { useMemo, useState } from 'react';
import { generatePvCycleCurve } from '../simulation/engineeringMath';
import {
  EngineConfig,
  EngineFaultId,
  LiveTelemetryFrame,
  UnitSystem,
} from '../types/engine';

interface PvCycleDiagramProps {
  config: EngineConfig;
  telemetry: LiveTelemetryFrame;
  activeFaults: EngineFaultId[];
  unitSystem: UnitSystem;
}

export const PvCycleDiagram: React.FC<PvCycleDiagramProps> = ({
  config,
  telemetry,
  activeFaults,
  unitSystem,
}) => {
  const [plotMode, setPlotMode] = useState<'pv' | 'ptheta'>('pv');

  const points = useMemo(
    () => generatePvCycleCurve(config, telemetry, activeFaults),
    [
      config.boreMm,
      config.strokeMm,
      config.compressionRatio,
      config.ignitionAdvanceDeg,
      telemetry.throttle,
      telemetry.boostPsi,
      telemetry.rpm,
      telemetry.afr,
      telemetry.engineRunning,
      telemetry.misfireCylinder,
      activeFaults,
    ],
  );

  const pScale = unitSystem === 'Imperial' ? 14.5038 : 1;
  const pUnit = unitSystem === 'Imperial' ? 'PSI' : 'bar';

  const maxPBar = useMemo(() => {
    let m = 45;
    for (const pt of points) {
      if (pt.pressureBar > m) m = pt.pressureBar;
    }
    return Math.ceil((m * 1.14) / 10) * 10;
  }, [points]);

  const W = 420;
  const H = 148;
  const padL = 38;
  const padR = 14;
  const padT = 12;
  const padB = 22;
  const plotW = W - padL - padR;
  const plotH = H - padT - padB;

  const cr = Math.max(7.5, config.compressionRatio);

  const xOf = (pt: { volumeRatio: number; thetaDeg: number }) =>
    plotMode === 'pv'
      ? padL + ((pt.volumeRatio - 1) / Math.max(1, cr - 1)) * plotW
      : padL + (pt.thetaDeg / 720) * plotW;

  const yOf = (pBar: number) => padT + plotH - (pBar / Math.max(1, maxPBar)) * plotH;

  const firingPath = useMemo(
    () =>
      points
        .map((pt, idx) => `${idx === 0 ? 'M' : 'L'} ${xOf(pt).toFixed(1)} ${yOf(pt.pressureBar).toFixed(1)}`)
        .join(' '),
    [points, plotMode, maxPBar, cr],
  );

  const motoringPath = useMemo(
    () =>
      points
        .map((pt, idx) => `${idx === 0 ? 'M' : 'L'} ${xOf(pt).toFixed(1)} ${yOf(pt.motoringBar).toFixed(1)}`)
        .join(' '),
    [points, plotMode, maxPBar, cr],
  );

  // Locate live crank angle point on the cycle curve
  const liveIdx = Math.min(
    points.length - 1,
    Math.max(0, Math.round((((telemetry.crankAngleDeg % 720) + 720) % 720) / 5)),
  );
  const livePt = points[liveIdx];

  const yTicks = [0, 0.33, 0.66, 1];
  const xTicks =
    plotMode === 'pv'
      ? [
          { label: 'TDC', val: 1 },
          { label: `${(1 + (cr - 1) * 0.5).toFixed(1)}V`, val: 1 + (cr - 1) * 0.5 },
          { label: `BDC (${cr.toFixed(1)}V)`, val: cr },
        ]
      : [
          { label: '0° TDC', val: 0 },
          { label: '180°', val: 180 },
          { label: '360°', val: 360 },
          { label: '540°', val: 540 },
          { label: '720°', val: 720 },
        ];

  return (
    <div className="flex flex-col justify-between h-full">
      <div className="flex items-center justify-between gap-2 mb-1.5">
        <div className="flex items-center gap-2 text-xs">
          <span className="font-semibold text-slate-900 dark:text-slate-100">
            {plotMode === 'pv' ? 'P-V Indicator Loop' : 'In-Cylinder P-θ Trace'}
          </span>
          <span className="text-[11px] font-mono-num text-slate-500 dark:text-slate-400">
            {telemetry.crankAngleDeg}° CA · {telemetry.strokePhase}
          </span>
        </div>

        <div className="flex items-center gap-1 bg-slate-100 dark:bg-[#0b0e14] p-0.5 rounded border border-slate-200 dark:border-white/10">
          <button
            type="button"
            onClick={() => setPlotMode('pv')}
            className={`px-2 py-0.5 text-[11px] font-medium rounded transition-colors cursor-pointer whitespace-nowrap ${
              plotMode === 'pv'
                ? 'bg-blue-600 text-white dark:bg-amber-500 dark:text-slate-950 font-semibold'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
            }`}
          >
            P-V Loop
          </button>
          <button
            type="button"
            onClick={() => setPlotMode('ptheta')}
            className={`px-2 py-0.5 text-[11px] font-medium rounded transition-colors cursor-pointer whitespace-nowrap ${
              plotMode === 'ptheta'
                ? 'bg-blue-600 text-white dark:bg-amber-500 dark:text-slate-950 font-semibold'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
            }`}
          >
            P-θ (720°)
          </button>
        </div>
      </div>

      <svg
        viewBox={`0 0 ${W} ${H}`}
        className="w-full h-[148px] bg-slate-50 dark:bg-[#0c0f15] border border-slate-200 dark:border-white/10 rounded block"
      >
        {/* Horizontal Pressure Gridlines */}
        {yTicks.map((frac) => {
          const pBar = maxPBar * frac;
          const y = yOf(pBar);
          return (
            <g key={frac}>
              <line
                x1={padL}
                y1={y}
                x2={W - padR}
                y2={y}
                className="stroke-slate-200 dark:stroke-white/8"
                strokeWidth="1"
              />
              <text
                x={padL - 5}
                y={y + 3}
                textAnchor="end"
                className="fill-slate-500 dark:fill-slate-400 text-[8.5px] font-mono-num"
              >
                {Math.round(pBar * pScale)}
              </text>
            </g>
          );
        })}

        {/* Vertical Axis Ticks */}
        {xTicks.map((tk) => {
          const x =
            plotMode === 'pv'
              ? padL + ((tk.val - 1) / Math.max(1, cr - 1)) * plotW
              : padL + (tk.val / 720) * plotW;
          return (
            <g key={tk.label}>
              <line
                x1={x}
                y1={padT}
                x2={x}
                y2={H - padB}
                className="stroke-slate-200 dark:stroke-white/6"
                strokeWidth="1"
              />
              <text
                x={x}
                y={H - 6}
                textAnchor="middle"
                className="fill-slate-500 dark:fill-slate-400 text-[8.5px] font-mono-num"
              >
                {tk.label}
              </text>
            </g>
          );
        })}

        {/* Unit label */}
        <text
          x={padL + 4}
          y={padT + 9}
          className="fill-slate-500 dark:fill-slate-400 text-[8.5px] font-mono-num"
        >
          P ({pUnit})
        </text>

        {/* Motoring Baseline Curve */}
        <path
          d={motoringPath}
          fill="none"
          className="stroke-slate-400 dark:stroke-slate-500"
          strokeWidth="1.2"
          strokeDasharray="3 3"
        />

        {/* Active Firing Pressure Loop with Work Area Fill */}
        <path
          d={plotMode === 'pv' ? `${firingPath} Z` : firingPath}
          className={
            plotMode === 'pv'
              ? 'fill-blue-600/12 dark:fill-amber-500/15 stroke-blue-600 dark:stroke-amber-400'
              : 'fill-none stroke-blue-600 dark:stroke-amber-400'
          }
          strokeWidth="2"
          strokeLinejoin="round"
        />

        {/* Synchronized Live Crank Position Marker */}
        {livePt && (
          <g>
            <circle
              cx={xOf(livePt)}
              cy={yOf(livePt.pressureBar)}
              r="4"
              className="fill-cyan-600 dark:fill-cyan-400 stroke-white dark:stroke-slate-950"
              strokeWidth="1.5"
            />
          </g>
        )}
      </svg>

      <div className="flex items-center justify-between text-[11px] font-mono-num text-slate-500 dark:text-slate-400 mt-1">
        <span>
          IMEP <strong className="text-slate-900 dark:text-slate-100">{telemetry.imepBar.toFixed(1)} bar</strong> · BMEP{' '}
          <strong className="text-blue-600 dark:text-amber-400">{telemetry.bmepBar.toFixed(1)} bar</strong>
        </span>
        <span>
          Peak P:{' '}
          <strong className="text-slate-900 dark:text-slate-100">
            {Math.round(telemetry.cylinderPressureBar * pScale)} {pUnit}
          </strong>
        </span>
      </div>
    </div>
  );
};
