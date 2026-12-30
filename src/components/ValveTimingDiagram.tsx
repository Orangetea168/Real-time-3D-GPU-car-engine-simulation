import React from 'react';
import { CamProfile, EngineConfig, LiveTelemetryFrame } from '../types/engine';

interface ValveTimingDiagramProps {
  config: EngineConfig;
  telemetry: LiveTelemetryFrame;
  onJumpCrankDeg: (deg: number) => void;
}

interface CamEvents {
  ivoBtdc: number; // Intake valve opens before TDC (360°)
  ivcAbdc: number; // Intake valve closes after BDC (540°)
  evoBbdc: number; // Exhaust valve opens before BDC (180°)
  evcAtdc: number; // Exhaust valve closes after TDC (360°)
  intakeDur: number;
  exhaustDur: number;
  overlapDeg: number;
  maxLiftMm: number;
}

function getCamEvents(profile: CamProfile): CamEvents {
  switch (profile) {
    case 'Street':
      return {
        ivoBtdc: 9,
        ivcAbdc: 35,
        evoBbdc: 38,
        evcAtdc: 9,
        intakeDur: 224,
        exhaustDur: 227,
        overlapDeg: 18,
        maxLiftMm: 10.2,
      };
    case 'Sport':
      return {
        ivoBtdc: 18,
        ivcAbdc: 48,
        evoBbdc: 50,
        evcAtdc: 18,
        intakeDur: 246,
        exhaustDur: 248,
        overlapDeg: 36,
        maxLiftMm: 11.8,
      };
    case 'Race':
      return {
        ivoBtdc: 31,
        ivcAbdc: 64,
        evoBbdc: 66,
        evcAtdc: 31,
        intakeDur: 275,
        exhaustDur: 277,
        overlapDeg: 62,
        maxLiftMm: 13.4,
      };
  }
}

function polarToCartesian(cx: number, cy: number, r: number, angleDegClockwiseFromTop: number) {
  const rad = ((angleDegClockwiseFromTop - 90) * Math.PI) / 180;
  return {
    x: cx + r * Math.cos(rad),
    y: cy + r * Math.sin(rad),
  };
}

function describeArc(
  cx: number,
  cy: number,
  r: number,
  startDeg: number,
  endDeg: number,
): string {
  const sweep = ((endDeg - startDeg) % 360 + 360) % 360;
  const start = polarToCartesian(cx, cy, r, startDeg);
  const end = polarToCartesian(cx, cy, r, endDeg);
  const largeArc = sweep > 180 ? 1 : 0;
  return `M ${start.x.toFixed(1)} ${start.y.toFixed(1)} A ${r} ${r} 0 ${largeArc} 1 ${end.x.toFixed(1)} ${end.y.toFixed(1)}`;
}

export const ValveTimingDiagram: React.FC<ValveTimingDiagramProps> = ({
  config,
  telemetry,
  onJumpCrankDeg,
}) => {
  const cam = getCamEvents(config.camProfile);
  const sparkBtdc = Math.max(4, Math.round(14 + config.ignitionAdvanceDeg));

  // Map 0..720° CA onto two concentric revolutions on the 360° crank circle:
  // Outer ring (r=54): Intake (360° -> 540° -> 720°) & Compression
  // Inner ring (r=42): Power (0° -> 180°) & Exhaust (180° -> 360°)
  const cx = 78;
  const cy = 78;
  const rOuter = 54;
  const rInner = 40;

  // Angles on 360° crank dial (0° = TDC at top, 180° = BDC at bottom)
  const ivoDial = 360 - cam.ivoBtdc;
  const ivcDial = 180 + cam.ivcAbdc;
  const evoDial = 180 - cam.evoBbdc;
  const evcDial = cam.evcAtdc;
  const sparkDial = 360 - sparkBtdc;

  const crankDialDeg = telemetry.crankAngleDeg % 360;
  const isSecondRev = telemetry.crankAngleDeg >= 360;
  const needleTip = polarToCartesian(cx, cy, isSecondRev ? rOuter + 6 : rInner + 6, crankDialDeg);
  const sparkPt = polarToCartesian(cx, cy, rOuter, sparkDial);

  return (
    <div className="flex flex-col gap-3">
      {/* Polar 720° Crank & Valve Phase Wheel */}
      <div className="flex items-center gap-3.5 bg-slate-50 dark:bg-[#0c0f15] border border-slate-200 dark:border-white/10 rounded p-2.5">
        <svg viewBox="0 0 156 156" className="w-[144px] h-[144px] shrink-0">
          {/* Reference TDC / BDC crosshair */}
          <line x1={cx} y1={14} x2={cx} y2={142} className="stroke-slate-300 dark:stroke-white/10" strokeWidth="1" strokeDasharray="2 2" />
          <line x1={16} y1={cy} x2={140} y2={cy} className="stroke-slate-200 dark:stroke-white/6" strokeWidth="1" />

          {/* Base Revolution Rings */}
          <circle cx={cx} cy={cy} r={rOuter} fill="none" className="stroke-slate-200 dark:stroke-white/10" strokeWidth="6" />
          <circle cx={cx} cy={cy} r={rInner} fill="none" className="stroke-slate-200 dark:stroke-white/10" strokeWidth="6" />

          {/* Intake Valve Open Arc (Blue, Outer Ring) */}
          <path
            d={describeArc(cx, cy, rOuter, ivoDial, ivcDial)}
            fill="none"
            stroke="#0284c7"
            strokeWidth="6.5"
            strokeLinecap="round"
          />

          {/* Exhaust Valve Open Arc (Coral Red, Inner Ring) */}
          <path
            d={describeArc(cx, cy, rInner, evoDial, evcDial)}
            fill="none"
            stroke="#e11d48"
            strokeWidth="6.5"
            strokeLinecap="round"
          />

          {/* Valve Overlap Arc at Gas-Exchange TDC (Amber highlight between rings) */}
          <path
            d={describeArc(cx, cy, (rOuter + rInner) / 2, ivoDial, evcDial)}
            fill="none"
            stroke="#d97706"
            strokeWidth="4"
          />

          {/* Ignition Spark Event Marker (BTDC) */}
          <circle cx={sparkPt.x} cy={sparkPt.y} r="4.5" fill="#f59e0b" stroke="#ffffff" strokeWidth="1.5" />

          {/* Live Synchronized Crankshaft Needle */}
          <line
            x1={cx}
            y1={cy}
            x2={needleTip.x}
            y2={needleTip.y}
            className="stroke-slate-900 dark:stroke-slate-100"
            strokeWidth="2"
            strokeLinecap="round"
          />
          <circle cx={cx} cy={cy} r="3.5" className="fill-slate-900 dark:fill-slate-100" />

          {/* TDC / BDC Labels */}
          <text x={cx} y={10} textAnchor="middle" className="fill-slate-700 dark:fill-slate-300 text-[9px] font-mono-num font-semibold">
            TDC 0° / 360°
          </text>
          <text x={cx} y={153} textAnchor="middle" className="fill-slate-500 text-[9px] font-mono-num">
            BDC 180° / 540°
          </text>
        </svg>

        <div className="space-y-1.5 text-[11px]">
          <div className="font-semibold text-slate-900 dark:text-slate-100">
            {config.camProfile} Cam Timing
          </div>
          <div className="flex items-center gap-1.5 text-sky-700 dark:text-sky-400 font-mono-num">
            <span className="w-2.5 h-1.5 bg-sky-600 rounded-xs inline-block" />
            Intake: {cam.intakeDur}° ({cam.ivoBtdc}° BTDC – {cam.ivcAbdc}° ABDC)
          </div>
          <div className="flex items-center gap-1.5 text-rose-700 dark:text-rose-400 font-mono-num">
            <span className="w-2.5 h-1.5 bg-rose-600 rounded-xs inline-block" />
            Exhaust: {cam.exhaustDur}° ({cam.evoBbdc}° BBDC – {cam.evcAtdc}° ATDC)
          </div>
          <div className="flex items-center gap-1.5 text-amber-700 dark:text-amber-400 font-mono-num">
            <span className="w-2.5 h-1.5 bg-amber-500 rounded-xs inline-block" />
            Overlap: {cam.overlapDeg}° · Max Lift {cam.maxLiftMm} mm
          </div>
          <div className="text-slate-600 dark:text-slate-400 font-mono-num">
            Spark Ignition: {sparkBtdc}° BTDC ({720 - sparkBtdc}° CA)
          </div>
        </div>
      </div>

      {/* Interactive Crank-Angle Event Jump Controls & Engineering Explanation */}
      <div className="flex flex-col gap-3">
        <div className="bg-slate-50 dark:bg-[#0c0f15] border border-slate-200 dark:border-white/10 rounded p-3 space-y-2">
          <div className="flex items-center justify-between text-xs">
            <span className="font-semibold text-slate-900 dark:text-slate-100">
              Inspect 4-Stroke Cycle Events
            </span>
            <span className="font-mono-num text-[11px] text-blue-700 dark:text-amber-400">
              Now: {telemetry.crankAngleDeg}° ({telemetry.strokePhase})
            </span>
          </div>
          <p className="text-[11px] text-slate-600 dark:text-slate-400 leading-relaxed">
            Click any cycle landmark to freeze the 3D crankshaft at that exact degree and inspect valve lift, piston height, and combustion flame directly inside the cutaway block.
          </p>
          <div className="grid grid-cols-2 gap-1.5 pt-1">
            <button
              type="button"
              onClick={() => onJumpCrankDeg(720 - sparkBtdc)}
              className="px-2.5 py-1.5 text-[11px] font-mono-num text-left rounded border border-slate-300 dark:border-white/12 bg-white dark:bg-[#141924] hover:border-blue-600 dark:hover:border-amber-500 text-slate-800 dark:text-slate-100 transition-colors cursor-pointer"
            >
              Spark ({sparkBtdc}° BTDC)
            </button>
            <button
              type="button"
              onClick={() => onJumpCrankDeg(45)}
              className="px-2.5 py-1.5 text-[11px] font-mono-num text-left rounded border border-slate-300 dark:border-white/12 bg-white dark:bg-[#141924] hover:border-blue-600 dark:hover:border-amber-500 text-slate-800 dark:text-slate-100 transition-colors cursor-pointer"
            >
              Peak Power (45° CA)
            </button>
            <button
              type="button"
              onClick={() => onJumpCrankDeg(360)}
              className="px-2.5 py-1.5 text-[11px] font-mono-num text-left rounded border border-slate-300 dark:border-white/12 bg-white dark:bg-[#141924] hover:border-blue-600 dark:hover:border-amber-500 text-slate-800 dark:text-slate-100 transition-colors cursor-pointer"
            >
              Valve Overlap (360°)
            </button>
            <button
              type="button"
              onClick={() => onJumpCrankDeg(450)}
              className="px-2.5 py-1.5 text-[11px] font-mono-num text-left rounded border border-slate-300 dark:border-white/12 bg-white dark:bg-[#141924] hover:border-blue-600 dark:hover:border-amber-500 text-slate-800 dark:text-slate-100 transition-colors cursor-pointer"
            >
              Mid-Intake (450° CA)
            </button>
          </div>
        </div>

        <div className="bg-slate-50 dark:bg-[#0c0f15] border border-slate-200 dark:border-white/10 rounded p-3 flex flex-col justify-between text-[11px]">
          <div>
            <div className="text-xs font-semibold text-slate-900 dark:text-slate-100">
              Gas-Exchange Engineering Takeaway
            </div>
            <p className="text-slate-600 dark:text-slate-400 mt-1.5 leading-relaxed">
              {config.camProfile === 'Race'
                ? 'Race cams hold both valves open simultaneously for 62° across TDC (overlap). High-velocity exhaust scavenging pulls fresh charge in above 6,500 RPM, pushing volumetric efficiency over 100%, at the expense of rough low-RPM idle.'
                : config.camProfile === 'Sport'
                  ? 'Sport cam timing balances 36° of overlap for crisp mid-to-high RPM cylinder filling while keeping low-speed intake charge reversion minimal.'
                  : 'Street cams keep overlap tight (18°) to maximize manifold vacuum, stable idle quality, and low-end torque response below 4,500 RPM.'}
            </p>
          </div>
          <div className="pt-2 mt-2 border-t border-slate-200 dark:border-white/10 font-mono-num text-slate-700 dark:text-slate-300 flex items-center justify-between">
            <span>Live VE: {telemetry.volumetricEfficiency.toFixed(1)}%</span>
            <span>Crank Speed: {telemetry.rpm} RPM</span>
          </div>
        </div>
      </div>
    </div>
  );
};
