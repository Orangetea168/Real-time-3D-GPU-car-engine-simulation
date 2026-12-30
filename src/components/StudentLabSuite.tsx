import React, { useEffect, useState } from 'react';
import { CheckCircle2, Circle, HelpCircle, RotateCcw } from 'lucide-react';
import {
  ComputedEngineSpecs,
  EngineConfig,
  LiveTelemetryFrame,
} from '../types/engine';

interface LiveEquationsPanelProps {
  config: EngineConfig;
  specs: ComputedEngineSpecs;
  telemetry: LiveTelemetryFrame;
}

export const LiveEquationsPanel: React.FC<LiveEquationsPanelProps> = ({
  config,
  specs,
  telemetry,
}) => {
  const liveKw = (telemetry.hp * 0.7457).toFixed(1);
  const instPistonSpeedMs = ((2 * (config.strokeMm / 1000) * telemetry.rpm) / 60).toFixed(1);
  const singleCylCc = Math.round(specs.displacementCc / specs.cylinders);

  return (
    <div className="grid grid-cols-1 gap-2.5 text-xs">
      {/* Eq 1: Swept Displacement Volume */}
      <div className="bg-slate-50 dark:bg-[#0c0f15] border border-slate-200 dark:border-white/10 rounded p-2.5">
        <div className="flex items-center justify-between">
          <span className="font-semibold text-slate-900 dark:text-slate-100">Swept Displacement</span>
          <span className="font-mono-num text-[11px] text-blue-700 dark:text-amber-400">
            V_d = N_c · (π/4) · B² · S
          </span>
        </div>
        <div className="font-mono-num text-[11px] text-slate-600 dark:text-slate-400 mt-1.5">
          {specs.cylinders} × 0.7854 × ({config.boreMm} mm)² × {config.strokeMm} mm
        </div>
        <div className="font-mono-num text-sm font-semibold text-slate-900 dark:text-slate-100 mt-1">
          = {specs.displacementCc} cc ({specs.displacementLiters.toFixed(2)} L · {singleCylCc} cc/cyl)
        </div>
      </div>

      {/* Eq 2: Mean Piston Speed */}
      <div className="bg-slate-50 dark:bg-[#0c0f15] border border-slate-200 dark:border-white/10 rounded p-2.5">
        <div className="flex items-center justify-between">
          <span className="font-semibold text-slate-900 dark:text-slate-100">Mean Piston Speed</span>
          <span className="font-mono-num text-[11px] text-blue-700 dark:text-amber-400">
            S̄_p = 2 · S · N / 60
          </span>
        </div>
        <div className="font-mono-num text-[11px] text-slate-600 dark:text-slate-400 mt-1.5">
          2 × {(config.strokeMm / 1000).toFixed(3)} m × {telemetry.rpm} RPM / 60
        </div>
        <div className="font-mono-num text-sm font-semibold text-slate-900 dark:text-slate-100 mt-1">
          = {instPistonSpeedMs} m/s{' '}
          <span className="text-[11px] font-normal text-slate-500">
            (Redline: {specs.meanPistonSpeedAtRedlineMs} m/s)
          </span>
        </div>
      </div>

      {/* Eq 3: Ideal Otto vs Brake Thermal Efficiency */}
      <div className="bg-slate-50 dark:bg-[#0c0f15] border border-slate-200 dark:border-white/10 rounded p-2.5">
        <div className="flex items-center justify-between">
          <span className="font-semibold text-slate-900 dark:text-slate-100">Otto Thermal Efficiency</span>
          <span className="font-mono-num text-[11px] text-blue-700 dark:text-amber-400">
            η = 1 − r_c^(1−γ)
          </span>
        </div>
        <div className="font-mono-num text-[11px] text-slate-600 dark:text-slate-400 mt-1.5">
          1 − ({config.compressionRatio.toFixed(1)})^(−0.30) [γ = 1.30]
        </div>
        <div className="font-mono-num text-sm font-semibold text-slate-900 dark:text-slate-100 mt-1">
          Ideal {specs.idealOttoEffPct.toFixed(1)}% · Brake {specs.thermalEfficiencyPct.toFixed(1)}%
        </div>
      </div>

      {/* Eq 4: Brake Mean Effective Pressure (BMEP) */}
      <div className="bg-slate-50 dark:bg-[#0c0f15] border border-slate-200 dark:border-white/10 rounded p-2.5">
        <div className="flex items-center justify-between">
          <span className="font-semibold text-slate-900 dark:text-slate-100">Brake Mean Effective P</span>
          <span className="font-mono-num text-[11px] text-blue-700 dark:text-amber-400">
            BMEP = 4π · τ / V_d
          </span>
        </div>
        <div className="font-mono-num text-[11px] text-slate-600 dark:text-slate-400 mt-1.5">
          4π × {Math.max(0, Math.round(telemetry.torqueNm))} Nm / {specs.displacementLiters.toFixed(2)} L
        </div>
        <div className="font-mono-num text-sm font-semibold text-slate-900 dark:text-slate-100 mt-1">
          = {telemetry.bmepBar.toFixed(1)} bar{' '}
          <span className="text-[11px] font-normal text-slate-500">
            (Peak WOT: {specs.peakBmepBar.toFixed(1)} bar)
          </span>
        </div>
      </div>

      {/* Eq 5: Brake Power */}
      <div className="bg-slate-50 dark:bg-[#0c0f15] border border-slate-200 dark:border-white/10 rounded p-2.5">
        <div className="flex items-center justify-between">
          <span className="font-semibold text-slate-900 dark:text-slate-100">Shaft Brake Power</span>
          <span className="font-mono-num text-[11px] text-blue-700 dark:text-amber-400">
            P_b = 2π · N · τ / 60k
          </span>
        </div>
        <div className="font-mono-num text-[11px] text-slate-600 dark:text-slate-400 mt-1.5">
          2π × {telemetry.rpm} × {Math.max(0, Math.round(telemetry.torqueNm))} Nm / 60,000
        </div>
        <div className="font-mono-num text-sm font-semibold text-slate-900 dark:text-slate-100 mt-1">
          = {liveKw} kW ({Math.round(telemetry.hp)} HP)
        </div>
      </div>

      {/* Eq 6: Air Mass Flow & Volumetric Efficiency */}
      <div className="bg-slate-50 dark:bg-[#0c0f15] border border-slate-200 dark:border-white/10 rounded p-2.5">
        <div className="flex items-center justify-between">
          <span className="font-semibold text-slate-900 dark:text-slate-100">Intake Air Mass Flow</span>
          <span className="font-mono-num text-[11px] text-blue-700 dark:text-amber-400">
            ṁ_a = η_v · ρ · V_d · N/120
          </span>
        </div>
        <div className="font-mono-num text-[11px] text-slate-600 dark:text-slate-400 mt-1.5">
          VE {telemetry.volumetricEfficiency.toFixed(0)}% · Boost {(telemetry.boostPsi / 14.5038).toFixed(2)} bar
        </div>
        <div className="font-mono-num text-sm font-semibold text-slate-900 dark:text-slate-100 mt-1">
          = {telemetry.airMassFlowGs.toFixed(1)} g/s{' '}
          <span className="text-[11px] font-normal text-slate-500">
            (BSFC {telemetry.bsfcGKwh > 0 ? `${telemetry.bsfcGKwh} g/kWh` : 'Idle'})
          </span>
        </div>
      </div>
    </div>
  );
};

// ---------- Interactive Student Lab Challenges & Concept Check Quiz ----------

interface QuizQuestion {
  id: string;
  question: string;
  options: string[];
  correctIndex: number;
  explanation: string;
}

const CONCEPT_QUIZ: QuizQuestion[] = [
  {
    id: 'q1',
    question: 'Why does an oversquare engine (Bore > Stroke) support a higher safe redline?',
    options: [
      'Shorter stroke lowers mean piston speed (2·S·N/60) at high RPM',
      'Larger bore reduces compression ratio automatically',
      'It eliminates the exhaust scavenging stroke',
    ],
    correctIndex: 0,
    explanation:
      'Mean piston speed scales directly with stroke length S. Reducing stroke allows higher RPM before inertial rod tensile stress exceeds material limits.',
  },
  {
    id: 'q2',
    question: 'In a 4-stroke Otto P-V indicator diagram, what does the enclosed area of the upper loop represent?',
    options: [
      'Parasitic alternator electrical draw',
      'Net Indicated Work per cycle (proportional to IMEP)',
      'Coolant heat rejection through the radiator',
    ],
    correctIndex: 1,
    explanation:
      'The integral ∮ P dV around the compression-combustion-expansion loop equals the indicated work performed on the piston per 720° cycle.',
  },
  {
    id: 'q3',
    question: 'What happens to air-fuel ratio (AFR) when a post-MAF turbo charge pipe develops a boost leak?',
    options: [
      'Mixture runs lean because extra oxygen enters the plenum',
      'Mixture runs rich because metered air escapes before reaching the cylinders',
      'AFR stays locked at 14.7:1 regardless of boost loss',
    ],
    correctIndex: 1,
    explanation:
      'The MAF sensor measures air upstream of the leak, so the ECU injects fuel for air that escaped into the atmosphere, producing a rich condition and P0299 underboost.',
  },
  {
    id: 'q4',
    question: 'How does increasing compression ratio r_c affect ideal Otto efficiency η = 1 − r_c^(1−γ)?',
    options: [
      'Raises thermal efficiency, but increases end-gas knock risk',
      'Lowers thermal efficiency due to higher pumping losses',
      'Has no thermodynamic effect unless paired with a turbocharger',
    ],
    correctIndex: 0,
    explanation:
      'Higher expansion ratios extract more mechanical work from combustion heat, but higher compression temperature pushes end-gas closer to auto-ignition (knock).',
  },
  {
    id: 'q5',
    question: 'Why does a Race camshaft with 62° of valve overlap improve peak horsepower above 6,500 RPM?',
    options: [
      'It doubles the ignition coil secondary voltage',
      'High-speed exhaust gas inertia scavenges the cylinder and draws fresh charge in early',
      'It reduces piston friction by 40%',
    ],
    correctIndex: 1,
    explanation:
      'At high RPM, outgoing exhaust pulse inertia creates a brief low-pressure wave across TDC overlap that helps pull fresh intake air-fuel mixture into the cylinder.',
  },
  {
    id: 'q6',
    question: 'If an alternator rectifier diode opens while the engine is running, what diagnostic reading confirms it?',
    options: [
      'Bus voltage drops below 12.6 V with high AC ripple (>0.5 V)',
      'Cylinder compression falls to 0 PSI across all cylinders',
      'Oil gallery pressure spikes above 9 bar',
    ],
    correctIndex: 0,
    explanation:
      'A failed rectifier diode breaks DC charging regulation, dropping bus voltage to battery level (~11.4 V under load) and leaking AC ripple onto the 12 V rail.',
  },
];

const CHALLENGES_KEY = 'kinetix_student_challenges_v1';

interface StudentChallengesPanelProps {
  config: EngineConfig;
  specs: ComputedEngineSpecs;
  examSolved: boolean;
}

export const StudentChallengesPanel: React.FC<StudentChallengesPanelProps> = ({
  config,
  specs,
  examSolved,
}) => {
  const [completedIds, setCompletedIds] = useState<string[]>(() => {
    try {
      const raw = localStorage.getItem(CHALLENGES_KEY);
      return raw ? (JSON.parse(raw) as string[]) : [];
    } catch {
      return [];
    }
  });

  const [quizIdx, setQuizIdx] = useState(0);
  const [selectedOpt, setSelectedOpt] = useState<number | null>(null);
  const [correctCount, setCorrectCount] = useState(0);
  const [answeredMap, setAnsweredMap] = useState<Record<string, boolean>>({});

  // Auto-verify live college engineering experiments against current build & telemetry!
  useEffect(() => {
    const newlyDone: string[] = [];
    if (config.aspiration === 'NA' && specs.boreStrokeRatio >= 1.12 && specs.specificHpPerLiter >= 105) {
      newlyDone.push('exp-oversquare');
    }
    if (specs.peakBmepBar >= 22.0) {
      newlyDone.push('exp-high-bmep');
    }
    if (config.compressionRatio >= 12.2 && specs.knockRiskScore <= 55) {
      newlyDone.push('exp-knock-tune');
    }
    if (examSolved) {
      newlyDone.push('exp-blind-diag');
    }
    if (newlyDone.length > 0) {
      setCompletedIds((prev) => {
        const merged = Array.from(new Set([...prev, ...newlyDone]));
        if (merged.length !== prev.length) {
          try {
            localStorage.setItem(CHALLENGES_KEY, JSON.stringify(merged));
          } catch {
            // ignore
          }
          return merged;
        }
        return prev;
      });
    }
  }, [config.aspiration, config.compressionRatio, specs.boreStrokeRatio, specs.specificHpPerLiter, specs.peakBmepBar, specs.knockRiskScore, examSolved]);

  const experiments = [
    {
      id: 'exp-oversquare',
      title: 'Oversquare High-Output NA Build',
      goal: 'Naturally aspirated, B/S ≥ 1.12, and ≥ 105 HP/L specific output',
      liveHint: `Now: ${config.aspiration} · B/S ${specs.boreStrokeRatio.toFixed(2)} · ${specs.specificHpPerLiter} HP/L`,
    },
    {
      id: 'exp-high-bmep',
      title: 'High-BMEP Forced Induction Target',
      goal: 'Reach Peak BMEP ≥ 22.0 bar using Turbo, TwinTurbo, or Blower',
      liveHint: `Now: Peak BMEP ${specs.peakBmepBar.toFixed(1)} bar`,
    },
    {
      id: 'exp-knock-tune',
      title: 'High-CR Knock-Safe ECU Calibration',
      goal: 'Set CR ≥ 12.2:1 while tuning AFR & Ignition Advance for Knock Index ≤ 55%',
      liveHint: `Now: CR ${config.compressionRatio.toFixed(1)}:1 · Knock Index ${specs.knockRiskScore}%`,
    },
    {
      id: 'exp-blind-diag',
      title: 'Blind Diagnostic Practical Repair',
      goal: 'Start Blind Exam in Diagnostics, isolate the hidden fault, and repair it',
      liveHint: examSolved ? 'Completed this session' : 'Open Diagnostics -> Blind Exam',
    },
  ];

  const q = CONCEPT_QUIZ[quizIdx];

  const handleSelectOption = (idx: number) => {
    setSelectedOpt(idx);
    if (!answeredMap[q.id]) {
      setAnsweredMap((prev) => ({ ...prev, [q.id]: true }));
      if (idx === q.correctIndex) {
        setCorrectCount((c) => c + 1);
      }
    }
  };

  return (
    <div className="flex flex-col gap-3.5">
      {/* Live Auto-Verified Lab Experiments */}
      <div className="space-y-1.5">
        <div className="flex items-center justify-between text-xs mb-1">
          <span className="font-semibold text-slate-900 dark:text-slate-100">
            Hands-On Engineering Lab Goals ({completedIds.length}/{experiments.length} Verified)
          </span>
          {completedIds.length > 0 && (
            <button
              type="button"
              onClick={() => {
                setCompletedIds([]);
                try {
                  localStorage.removeItem(CHALLENGES_KEY);
                } catch {
                  // ignore
                }
              }}
              className="flex items-center gap-1 text-[11px] text-slate-500 hover:text-slate-900 dark:hover:text-slate-200 cursor-pointer"
            >
              <RotateCcw className="w-3 h-3" />
              Reset
            </button>
          )}
        </div>

        <div className="grid grid-cols-1 gap-2">
          {experiments.map((exp) => {
            const done = completedIds.includes(exp.id);
            return (
              <div
                key={exp.id}
                className={`p-2.5 rounded border text-xs ${
                  done
                    ? 'bg-emerald-50 border-emerald-300 dark:bg-emerald-950/25 dark:border-emerald-500/40'
                    : 'bg-slate-50 border-slate-200 dark:bg-[#0c0f15] dark:border-white/10'
                }`}
              >
                <div className="flex items-start gap-1.5">
                  {done ? (
                    <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" />
                  ) : (
                    <Circle className="w-3.5 h-3.5 text-slate-400 shrink-0 mt-0.5" />
                  )}
                  <div className="min-w-0">
                    <div className="font-semibold text-[11px] text-slate-900 dark:text-slate-100 truncate">
                      {exp.title}
                    </div>
                    <div className="text-[10px] text-slate-600 dark:text-slate-400 mt-0.5 leading-snug">
                      {exp.goal}
                    </div>
                    <div className="text-[10px] font-mono-num text-blue-700 dark:text-amber-400 mt-1">
                      {done ? 'VERIFIED' : exp.liveHint}
                    </div>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Concept Check Quiz Stepper */}
      <div className="bg-slate-50 dark:bg-[#0c0f15] border border-slate-200 dark:border-white/10 rounded p-3 flex flex-col justify-between">
        <div>
          <div className="flex items-center justify-between text-xs mb-1.5">
            <span className="font-semibold text-slate-900 dark:text-slate-100 flex items-center gap-1.5">
              <HelpCircle className="w-3.5 h-3.5 text-blue-600 dark:text-amber-400" />
              Concept Check ({quizIdx + 1}/{CONCEPT_QUIZ.length})
            </span>
            <span className="font-mono-num text-[11px] text-slate-500 dark:text-slate-400">
              Correct: {correctCount}/{Object.keys(answeredMap).length}
            </span>
          </div>

          <div className="text-xs font-medium text-slate-900 dark:text-slate-100 leading-snug">
            {q.question}
          </div>

          <div className="space-y-1 mt-2">
            {q.options.map((opt, idx) => {
              const isChosen = selectedOpt === idx;
              const isRight = idx === q.correctIndex;
              const showResult = selectedOpt !== null;
              return (
                <button
                  key={idx}
                  type="button"
                  onClick={() => handleSelectOption(idx)}
                  className={`w-full text-left px-2.5 py-1.5 text-[11px] rounded border transition-colors cursor-pointer ${
                    showResult && isRight
                      ? 'bg-emerald-50 border-emerald-500 text-emerald-900 dark:bg-emerald-950/35 dark:border-emerald-500 dark:text-emerald-200 font-medium'
                      : showResult && isChosen && !isRight
                        ? 'bg-rose-50 border-rose-400 text-rose-800 dark:bg-rose-950/35 dark:border-rose-500 dark:text-rose-200'
                        : 'bg-white dark:bg-[#141924] border-slate-200 dark:border-white/10 text-slate-700 dark:text-slate-300 hover:border-blue-500 dark:hover:border-amber-500'
                  }`}
                >
                  {opt}
                </button>
              );
            })}
          </div>
        </div>

        <div className="flex items-center justify-between gap-3 mt-2 pt-2 border-t border-slate-200 dark:border-white/10">
          <div className="text-[10px] text-slate-600 dark:text-slate-400 leading-snug">
            {selectedOpt !== null ? q.explanation : 'Select an answer to check your thermodynamic intuition.'}
          </div>
          <button
            type="button"
            onClick={() => {
              setSelectedOpt(null);
              setQuizIdx((prev) => (prev + 1) % CONCEPT_QUIZ.length);
            }}
            className="px-2.5 py-1 text-[11px] font-semibold bg-blue-600 hover:bg-blue-500 dark:bg-amber-500 dark:hover:bg-amber-400 text-white dark:text-slate-950 rounded shrink-0 transition-colors cursor-pointer"
          >
            Next Question
          </button>
        </div>
      </div>
    </div>
  );
};
