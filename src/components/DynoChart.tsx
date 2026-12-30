import React, { useMemo, useState } from 'react';
import { DynoDataPoint, UnitSystem } from '../types/engine';

interface DynoChartProps {
  curve: DynoDataPoint[];
  baselineCurve: DynoDataPoint[] | null;
  livePullPoints: DynoDataPoint[];
  isPulling: boolean;
  liveRpm: number;
  unitSystem: UnitSystem;
  height?: number;
}

export const DynoChart: React.FC<DynoChartProps> = ({
  curve,
  baselineCurve,
  livePullPoints,
  isPulling,
  liveRpm,
  unitSystem,
  height = 200,
}) => {
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);

  const activeData = isPulling && livePullPoints.length > 1 ? livePullPoints : curve;

  const pwrMult = unitSystem === 'SI' ? 0.7457 : 1;
  const pwrLabel = unitSystem === 'SI' ? 'kW' : 'HP';
  const tqMult = unitSystem === 'SI' ? 1 : 0.737562;
  const tqLabel = unitSystem === 'SI' ? 'Nm' : 'lb-ft';
  const boostMult = unitSystem === 'SI' ? 1 / 14.5038 : 1;
  const boostLabel = unitSystem === 'SI' ? 'bar' : 'PSI';

  const bounds = useMemo(() => {
    const allPoints = [...curve, ...(baselineCurve ?? []), ...livePullPoints];
    let maxRpm = 9000;
    let maxVal = 300;
    let maxBoost = unitSystem === 'SI' ? 1.5 : 22;
    for (const p of allPoints) {
      if (p.rpm > maxRpm) maxRpm = p.rpm;
      const pwr = p.hp * pwrMult;
      const tq = p.torqueNm * tqMult;
      const bst = p.boostPsi * boostMult;
      if (pwr > maxVal) maxVal = pwr;
      if (tq > maxVal) maxVal = tq;
      if (bst > maxBoost) maxBoost = bst;
    }
    return {
      minRpm: 1500,
      maxRpm: Math.ceil(maxRpm / 1000) * 1000,
      maxVal: Math.ceil((maxVal * 1.12) / 100) * 100,
      maxBoost:
        unitSystem === 'SI'
          ? Math.max(1.5, Math.ceil(maxBoost * 2) / 2)
          : Math.max(15, Math.ceil(maxBoost / 5) * 5),
    };
  }, [curve, baselineCurve, livePullPoints, pwrMult, tqMult, boostMult, unitSystem]);

  const W = 640;
  const H = height;
  const padL = 44;
  const padR = 42;
  const padT = 14;
  const padB = 26;
  const plotW = W - padL - padR;
  const plotH = H - padT - padB;

  const xOf = (rpm: number) =>
    padL + ((rpm - bounds.minRpm) / Math.max(1, bounds.maxRpm - bounds.minRpm)) * plotW;
  const yOf = (val: number) => padT + plotH - (val / Math.max(1, bounds.maxVal)) * plotH;
  const yBoostOf = (val: number) =>
    padT + plotH - (Math.max(0, val) / Math.max(0.1, bounds.maxBoost)) * plotH;

  const buildPath = (pts: DynoDataPoint[], accessor: (p: DynoDataPoint) => number, yFn = yOf) => {
    if (pts.length === 0) return '';
    return pts
      .map((p, idx) => `${idx === 0 ? 'M' : 'L'} ${xOf(p.rpm).toFixed(1)} ${yFn(accessor(p)).toFixed(1)}`)
      .join(' ');
  };

  const hpPath = useMemo(() => buildPath(activeData, (p) => p.hp * pwrMult), [activeData, bounds, pwrMult]);
  const tqPath = useMemo(() => buildPath(activeData, (p) => p.torqueNm * tqMult), [activeData, bounds, tqMult]);
  const boostPath = useMemo(
    () => buildPath(activeData, (p) => p.boostPsi * boostMult, yBoostOf),
    [activeData, bounds, boostMult],
  );
  const baseHpPath = useMemo(
    () => (baselineCurve ? buildPath(baselineCurve, (p) => p.hp * pwrMult) : ''),
    [baselineCurve, bounds, pwrMult],
  );
  const baseTqPath = useMemo(
    () => (baselineCurve ? buildPath(baselineCurve, (p) => p.torqueNm * tqMult) : ''),
    [baselineCurve, bounds, tqMult],
  );

  const hasBoost = activeData.some((p) => p.boostPsi > 0.5);
  const hovered = hoverIdx !== null && activeData[hoverIdx] ? activeData[hoverIdx] : null;
  const liveCursorX = liveRpm >= bounds.minRpm && liveRpm <= bounds.maxRpm ? xOf(liveRpm) : null;

  const yTicks = 4;
  const xTickStep = bounds.maxRpm > 8500 ? 1500 : 1000;
  const xTicks: number[] = [];
  for (let r = 2000; r <= bounds.maxRpm; r += xTickStep) {
    xTicks.push(r);
  }

  const handleMouseMove = (e: React.MouseEvent<SVGSVGElement>) => {
    if (activeData.length === 0) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const relX = ((e.clientX - rect.left) / rect.width) * W;
    const targetRpm = bounds.minRpm + ((relX - padL) / plotW) * (bounds.maxRpm - bounds.minRpm);
    let bestIdx = 0;
    let bestDist = Infinity;
    for (let i = 0; i < activeData.length; i++) {
      const d = Math.abs(activeData[i].rpm - targetRpm);
      if (d < bestDist) {
        bestDist = d;
        bestIdx = i;
      }
    }
    setHoverIdx(bestIdx);
  };

  return (
    <div className="w-full select-none">
      <div className="flex items-center justify-between text-xs text-slate-600 dark:text-slate-400 mb-1.5 px-0.5">
        <div className="flex items-center gap-4">
          <span className="flex items-center gap-1.5 text-amber-600 dark:text-amber-400 font-medium">
            <span className="inline-block w-3 h-0.5 bg-amber-600 dark:bg-amber-400" />
            Power ({pwrLabel})
          </span>
          <span className="flex items-center gap-1.5 text-cyan-700 dark:text-cyan-400 font-medium">
            <span className="inline-block w-3 h-0.5 bg-cyan-600 dark:bg-cyan-400" />
            Torque ({tqLabel})
          </span>
          {hasBoost && (
            <span className="flex items-center gap-1.5 text-slate-600 dark:text-slate-300">
              <span className="inline-block w-3 h-0.5 border-t border-dashed border-slate-500 dark:border-slate-300" />
              Boost ({boostLabel})
            </span>
          )}
          {baselineCurve && (
            <span className="flex items-center gap-1.5 text-slate-500">
              <span className="inline-block w-3 h-0.5 border-t border-dotted border-slate-500" />
              Baseline
            </span>
          )}
        </div>
        {hovered ? (
          <div className="font-mono-num text-[11px] text-slate-900 dark:text-slate-200 flex items-center gap-3">
            <span>{hovered.rpm} RPM</span>
            <span className="text-amber-600 dark:text-amber-400">
              {(hovered.hp * pwrMult).toFixed(0)} {pwrLabel}
            </span>
            <span className="text-cyan-700 dark:text-cyan-400">
              {(hovered.torqueNm * tqMult).toFixed(0)} {tqLabel}
            </span>
            {hasBoost && (
              <span className="text-slate-600 dark:text-slate-300">
                {(hovered.boostPsi * boostMult).toFixed(unitSystem === 'SI' ? 2 : 1)} {boostLabel}
              </span>
            )}
          </div>
        ) : (
          <span className="text-[11px] text-slate-500 font-mono-num">
            SAE J1349 (25°C / 99 kPa) · Hover curve to probe
          </span>
        )}
      </div>

      <svg
        viewBox={`0 0 ${W} ${H}`}
        className="w-full h-auto block bg-slate-50 dark:bg-[#0c0f15] border border-slate-200 dark:border-white/10 rounded cursor-crosshair"
        onMouseMove={handleMouseMove}
        onMouseLeave={() => setHoverIdx(null)}
      >
        {Array.from({ length: yTicks + 1 }).map((_, idx) => {
          const val = (bounds.maxVal / yTicks) * idx;
          const y = yOf(val);
          return (
            <g key={idx}>
              <line
                x1={padL}
                y1={y}
                x2={W - padR}
                y2={y}
                className="stroke-slate-200 dark:stroke-white/7"
                strokeWidth="1"
              />
              <text
                x={padL - 6}
                y={y + 3}
                textAnchor="end"
                className="fill-slate-500 text-[9px] font-mono-num"
              >
                {Math.round(val)}
              </text>
              {hasBoost && (
                <text
                  x={W - padR + 6}
                  y={y + 3}
                  textAnchor="start"
                  className="fill-slate-500 text-[9px] font-mono-num"
                >
                  {((bounds.maxBoost / yTicks) * idx).toFixed(unitSystem === 'SI' ? 1 : 0)}
                </text>
              )}
            </g>
          );
        })}

        {xTicks.map((rpm) => {
          const x = xOf(rpm);
          return (
            <g key={rpm}>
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
                y={H - 8}
                textAnchor="middle"
                className="fill-slate-500 text-[9px] font-mono-num"
              >
                {(rpm / 1000).toFixed(1)}k
              </text>
            </g>
          );
        })}

        {baseHpPath && (
          <path
            d={baseHpPath}
            fill="none"
            stroke="rgba(217, 119, 6, 0.35)"
            strokeWidth="1.4"
            strokeDasharray="3 3"
          />
        )}
        {baseTqPath && (
          <path
            d={baseTqPath}
            fill="none"
            stroke="rgba(8, 145, 178, 0.35)"
            strokeWidth="1.4"
            strokeDasharray="3 3"
          />
        )}

        {hasBoost && boostPath && (
          <path
            d={boostPath}
            fill="none"
            className="stroke-slate-500/70 dark:stroke-slate-300/60"
            strokeWidth="1.2"
            strokeDasharray="4 3"
          />
        )}

        {tqPath && (
          <path
            d={tqPath}
            fill="none"
            stroke="#0891b2"
            strokeWidth="2.1"
            strokeLinejoin="round"
          />
        )}

        {hpPath && (
          <path
            d={hpPath}
            fill="none"
            stroke="#d97706"
            strokeWidth="2.2"
            strokeLinejoin="round"
          />
        )}

        {liveCursorX !== null && (
          <line
            x1={liveCursorX}
            y1={padT}
            x2={liveCursorX}
            y2={H - padB}
            className={isPulling ? 'stroke-amber-500' : 'stroke-slate-400/40 dark:stroke-white/25'}
            strokeWidth={isPulling ? '1.5' : '1'}
          />
        )}

        {hovered && (
          <g>
            <line
              x1={xOf(hovered.rpm)}
              y1={padT}
              x2={xOf(hovered.rpm)}
              y2={H - padB}
              className="stroke-slate-500/60 dark:stroke-white/40"
              strokeWidth="1"
              strokeDasharray="2 2"
            />
            <circle cx={xOf(hovered.rpm)} cy={yOf(hovered.hp * pwrMult)} r="3.5" fill="#d97706" />
            <circle cx={xOf(hovered.rpm)} cy={yOf(hovered.torqueNm * tqMult)} r="3.5" fill="#0891b2" />
          </g>
        )}
      </svg>
    </div>
  );
};
