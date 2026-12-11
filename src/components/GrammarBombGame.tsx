import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  CheckCircle2,
  Coins,
  Flame,
  Pause,
  Play,
  RotateCcw,
  Scissors,
  Sparkles,
  Timer,
  Trophy,
  Volume2,
  VolumeX,
  Zap,
} from 'lucide-react';
import type { AppState } from '../types';
import {
  BOMB_INITIAL_SECONDS,
  buildGrammarBombPool,
  calculateGrammarBombReward,
  createInitialBombSimulation,
  cutBombWire,
  stepGrammarBomb,
  TOTAL_BOMBS_PER_MISSION,
  WIRE_SPECS,
  WRONG_WIRE_PENALTY_SECONDS,
  type BombSoundEvent,
  type GrammarBombPhase,
  type GrammarBombQuestion,
  type GrammarBombRewardSummary,
  type GrammarBombSimulation,
} from '../lib/grammarBomb';
import { isSoundEnabled, setSoundEnabled, sfx } from '../lib/audio';

const BOMB_BEST_STORAGE_KEY = 'so-tay-anh-ngu-gb-best-v1';

export interface GrammarBombBest {
  bestScore: number;
  bestDefused: number;
  victories: number;
}

export function loadGrammarBombBest(): GrammarBombBest {
  try {
    const raw = window.localStorage.getItem(BOMB_BEST_STORAGE_KEY);
    if (!raw) return { bestScore: 0, bestDefused: 0, victories: 0 };
    const parsed = JSON.parse(raw) as Partial<GrammarBombBest>;
    return {
      bestScore: Number(parsed.bestScore) || 0,
      bestDefused: Number(parsed.bestDefused) || 0,
      victories: Number(parsed.victories) || 0,
    };
  } catch {
    return { bestScore: 0, bestDefused: 0, victories: 0 };
  }
}

function saveGrammarBombBest(next: GrammarBombBest): void {
  try {
    window.localStorage.setItem(BOMB_BEST_STORAGE_KEY, JSON.stringify(next));
  } catch {
    // Ignore storage quota errors
  }
}

interface BombHudSnapshot {
  phase: GrammarBombPhase;
  totalBombs: number;
  bombIndex: number;
  timeLeft: number;
  cutWrongIndices: number[];
  cutCorrectIndex: number | null;
  score: number;
  combo: number;
  bestCombo: number;
  bombsDefused: number;
  wrongCuts: number;
  penaltyFlash: number;
  defuseFlash: number;
  shake: number;
  endedEarly: boolean;
}

function snapshotBombHud(sim: GrammarBombSimulation): BombHudSnapshot {
  return {
    phase: sim.phase,
    totalBombs: sim.totalBombs,
    bombIndex: sim.bombIndex,
    timeLeft: sim.timeLeft,
    cutWrongIndices: [...sim.cutWrongIndices],
    cutCorrectIndex: sim.cutCorrectIndex,
    score: sim.score,
    combo: sim.combo,
    bestCombo: sim.bestCombo,
    bombsDefused: sim.bombsDefused,
    wrongCuts: sim.wrongCuts,
    penaltyFlash: sim.penaltyFlash,
    defuseFlash: sim.defuseFlash,
    shake: sim.shake,
    endedEarly: sim.endedEarly,
  };
}

function playBombEvents(events: BombSoundEvent[]): void {
  if (events.length === 0) return;
  const unique = new Set(events);
  if (unique.has('mission_victory')) {
    sfx.complete();
    return;
  }
  if (unique.has('bomb_explode')) {
    sfx.bombExplode();
    return;
  }
  if (unique.has('wire_correct')) sfx.wireDefuse();
  if (unique.has('wire_wrong')) sfx.bombPenalty();
  if (unique.has('tick_urgent')) sfx.bombTick();
}

export function GrammarBombCrestSvg({ className = 'h-16 w-16' }: { className?: string }) {
  return (
    <svg viewBox="0 0 96 96" className={className} aria-hidden="true">
      <defs>
        <linearGradient id="gb-casing" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor="#334155" />
          <stop offset="100%" stopColor="#0f172a" />
        </linearGradient>
        <linearGradient id="gb-spark" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor="#fef08a" />
          <stop offset="100%" stopColor="#f97316" />
        </linearGradient>
      </defs>
      {/* Top Fuse Neck */}
      <rect x="39" y="17" width="18" height="10" rx="3" fill="#475569" stroke="#94a3b8" strokeWidth="2" />
      {/* Curved Sparking Fuse */}
      <path d="M48 17 C48 9 59 7 65 11" fill="none" stroke="#f59e0b" strokeWidth="3.5" strokeLinecap="round" />
      <path
        d="M68 6 L70 11 L75 12 L70 14 L68 19 L66 14 L61 12 L66 11 Z"
        fill="url(#gb-spark)"
      />
      {/* Main Bomb Body */}
      <circle cx="48" cy="54" r="30" fill="url(#gb-casing)" stroke="#f59e0b" strokeWidth="3.5" />
      {/* Inner LED Timer Display */}
      <rect x="26" y="42" width="44" height="22" rx="5" fill="#020617" stroke="#334155" strokeWidth="2" />
      <text
        x="48"
        y="57.5"
        textAnchor="middle"
        fill="#fbbf24"
        fontSize="14"
        fontWeight="900"
        fontFamily="ui-monospace, SFMono-Regular, monospace"
      >
        15.0s
      </text>
      {/* 4 Mini Colored Wire Stubs */}
      <path d="M32 82 V90" stroke="#ef4444" strokeWidth="3.5" strokeLinecap="round" />
      <path d="M43 84 V91" stroke="#3b82f6" strokeWidth="3.5" strokeLinecap="round" />
      <path d="M53 84 V91" stroke="#f59e0b" strokeWidth="3.5" strokeLinecap="round" />
      <path d="M64 82 V90" stroke="#10b981" strokeWidth="3.5" strokeLinecap="round" />
    </svg>
  );
}

interface GrammarBombGameProps {
  state: AppState;
  autoStart?: boolean;
  onBackToHub: () => void;
  onFinishGame: (xp: number, coins: number) => void;
  onOpenCompanion: () => void;
}

export function GrammarBombGame({
  state,
  autoStart = false,
  onBackToHub,
  onFinishGame,
  onOpenCompanion,
}: GrammarBombGameProps) {
  const simRef = useRef<GrammarBombSimulation>(
    createInitialBombSimulation(autoStart ? 'playing' : 'title', TOTAL_BOMBS_PER_MISSION),
  );
  const rewardClaimedRef = useRef(false);

  const [hud, setHud] = useState<BombHudSnapshot>(() => snapshotBombHud(simRef.current));
  const [poolSeed, setPoolSeed] = useState<number>(() => Date.now());
  const [soundOn, setSoundOn] = useState<boolean>(() => isSoundEnabled());
  const [bestStats, setBestStats] = useState<GrammarBombBest>(() => loadGrammarBombBest());
  const [finalReward, setFinalReward] = useState<GrammarBombRewardSummary | null>(null);
  const [hoveredWire, setHoveredWire] = useState<number | null>(null);
  const [lastCallout, setLastCallout] = useState<{
    id: number;
    kind: 'defuse' | 'penalty';
    text: string;
    detail?: string;
  } | null>(null);

  const questionPool = useMemo(
    () => buildGrammarBombPool(state.questionBank, poolSeed),
    [state.questionBank, poolSeed],
  );

  const currentQuestion: GrammarBombQuestion | undefined =
    questionPool.length > 0 ? questionPool[hud.bombIndex % questionPool.length] : undefined;

  // Mirror state to document.body.dataset.state for deterministic accessibility & automation hooks
  useEffect(() => {
    const bodyState =
      hud.phase === 'victory' || hud.phase === 'detonated'
        ? 'gameover'
        : hud.phase === 'defused_transition'
          ? 'playing'
          : hud.phase;
    document.body.dataset.state = bodyState;
    return () => {
      delete document.body.dataset.state;
    };
  }, [hud.phase]);

  const finalizeMission = useCallback(
    (sim: GrammarBombSimulation) => {
      if (rewardClaimedRef.current) return;
      rewardClaimedRef.current = true;
      const reward = calculateGrammarBombReward(sim);
      setFinalReward(reward);
      if (reward.xp > 0 || reward.coins > 0) {
        onFinishGame(reward.xp, reward.coins);
      }
      setBestStats((prev) => {
        const next: GrammarBombBest = {
          bestScore: Math.max(prev.bestScore, sim.score),
          bestDefused: Math.max(prev.bestDefused, sim.bombsDefused),
          victories: prev.victories + (sim.phase === 'victory' ? 1 : 0),
        };
        saveGrammarBombBest(next);
        return next;
      });
    },
    [onFinishGame],
  );

  const startFreshMission = useCallback(() => {
    const fresh = createInitialBombSimulation('playing', TOTAL_BOMBS_PER_MISSION);
    simRef.current = fresh;
    rewardClaimedRef.current = false;
    setFinalReward(null);
    setLastCallout(null);
    setHoveredWire(null);
    setPoolSeed(Date.now());
    setHud(snapshotBombHud(fresh));
    sfx.pop();
  }, []);

  const togglePause = useCallback(() => {
    const sim = simRef.current;
    if (sim.phase === 'playing') {
      sim.phase = 'paused';
      setHud(snapshotBombHud(sim));
      sfx.pop();
    } else if (sim.phase === 'paused') {
      sim.phase = 'playing';
      setHud(snapshotBombHud(sim));
      sfx.pop();
    }
  }, []);

  const toggleMute = useCallback(() => {
    const next = !isSoundEnabled();
    setSoundEnabled(next);
    setSoundOn(next);
    if (next) sfx.pop();
  }, []);

  const handleFinishEarly = useCallback(() => {
    const sim = simRef.current;
    if (sim.phase !== 'paused' && sim.phase !== 'playing') return;
    sim.endedEarly = true;
    sim.phase = 'detonated';
    setHud(snapshotBombHud(sim));
    finalizeMission(sim);
    sfx.complete();
  }, [finalizeMission]);

  // Continuous smooth 15s countdown timer loop
  useEffect(() => {
    let rafId = 0;
    let lastTs = performance.now();
    let syncAccum = 0;

    const tick = (now: number) => {
      const dt = Math.min(0.05, Math.max(0, (now - lastTs) / 1000));
      lastTs = now;
      const sim = simRef.current;

      if (sim.phase === 'playing' || sim.phase === 'defused_transition') {
        const prevPhase = sim.phase;
        const prevBombIdx = sim.bombIndex;
        const events = stepGrammarBomb(sim, dt);
        if (events.length > 0) playBombEvents(events);

        const nextPhase = sim.phase as GrammarBombPhase;
        const ended = nextPhase === 'victory' || nextPhase === 'detonated';
        if (ended || nextPhase !== prevPhase || sim.bombIndex !== prevBombIdx) {
          if (sim.bombIndex !== prevBombIdx) {
            setLastCallout(null);
          }
          setHud(snapshotBombHud(sim));
          if (ended) {
            finalizeMission(sim);
          }
        } else {
          syncAccum += dt;
          if (syncAccum >= 0.08) {
            syncAccum = 0;
            setHud(snapshotBombHud(sim));
          }
        }
      }

      rafId = window.requestAnimationFrame(tick);
    };

    rafId = window.requestAnimationFrame(tick);
    return () => window.cancelAnimationFrame(rafId);
  }, [finalizeMission]);

  const handleCutWire = useCallback(
    (wireIdx: number) => {
      const sim = simRef.current;
      if (sim.phase !== 'playing' || !currentQuestion) return;

      const result = cutBombWire(sim, wireIdx, currentQuestion);
      if (!result.handled) return;

      playBombEvents(result.events);
      setHud(snapshotBombHud(sim));

      if (result.correct) {
        setLastCallout({
          id: Date.now(),
          kind: 'defuse',
          text: `ĐÃ GỠ BOM! +${result.pointsEarned ?? 100} điểm`,
          detail: currentQuestion.explanation,
        });
      } else {
        setLastCallout({
          id: Date.now(),
          kind: 'penalty',
          text: result.detonated
            ? `Cắt nhầm dây — Hết giờ (-${WRONG_WIRE_PENALTY_SECONDS}s)!`
            : `Cắt nhầm dây! -${WRONG_WIRE_PENALTY_SECONDS} giây — Chọn lại nhanh!`,
          detail: result.detonated ? currentQuestion.explanation : undefined,
        });
        if (result.detonated) {
          finalizeMission(sim);
        }
      }
    },
    [currentQuestion, finalizeMission],
  );

  // Keyboard shortcuts
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;
      const key = e.key.toLowerCase();
      const phase = simRef.current.phase;

      if (phase === 'title') {
        if (key === 'enter' || key === ' ') {
          e.preventDefault();
          startFreshMission();
        }
        return;
      }

      if (key === 'm') {
        e.preventDefault();
        toggleMute();
        return;
      }

      if (key === 'escape' || key === 'p') {
        if (phase === 'playing' || phase === 'paused') {
          e.preventDefault();
          togglePause();
        }
        return;
      }

      if (key === 'r' && (phase === 'playing' || phase === 'paused' || phase === 'victory' || phase === 'detonated')) {
        e.preventDefault();
        startFreshMission();
        return;
      }

      if (phase !== 'playing') return;

      if (key === 'a' || key === '1') handleCutWire(0);
      else if (key === 'b' || key === '2') handleCutWire(1);
      else if (key === 'c' || key === '3') handleCutWire(2);
      else if (key === 'd' || key === '4') handleCutWire(3);
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [handleCutWire, startFreshMission, toggleMute, togglePause]);

  const timePct = Math.max(0, Math.min(100, (hud.timeLeft / BOMB_INITIAL_SECONDS) * 100));
  const timerUrgency =
    hud.phase === 'defused_transition'
      ? 'safe'
      : hud.timeLeft <= 4
        ? 'critical'
        : hud.timeLeft <= 8
          ? 'warning'
          : 'normal';

  const formattedPromptParts = useMemo(() => {
    if (!currentQuestion) return { before: '', after: '', hasBlank: false };
    const match = currentQuestion.prompt.match(/_{2,}/);
    if (!match || match.index === undefined) {
      return { before: currentQuestion.prompt, after: '', hasBlank: false };
    }
    return {
      before: currentQuestion.prompt.slice(0, match.index),
      after: currentQuestion.prompt.slice(match.index + match[0].length),
      hasBlank: true,
    };
  }, [currentQuestion]);

  const shakeStyle =
    hud.shake > 0.3
      ? {
          transform: `translate3d(${Math.round(Math.sin(hud.timeLeft * 65) * hud.shake * 0.5)}px, ${Math.round(
            Math.cos(hud.timeLeft * 55) * hud.shake * 0.35,
          )}px, 0)`,
        }
      : undefined;

  return (
    <div className="space-y-3" data-game="grammar-bomb">
      {/* Unified Top Tactical HUD Bar */}
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-slate-800 bg-slate-900 px-3.5 py-2.5 text-white">
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={onBackToHub}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-800 px-2.5 py-1.5 text-xs font-bold text-slate-200 transition hover:bg-slate-700"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            Games
          </button>

          <div className="flex items-center gap-2 border-l border-slate-700 pl-3">
            <Scissors className="h-4 w-4 text-amber-400" />
            <span className="font-mono-num text-sm font-extrabold">
              Bom {Math.min(hud.bombIndex + 1, hud.totalBombs)}/{hud.totalBombs}
            </span>
            <div className="hidden items-center gap-1 sm:flex" aria-label="Tiến độ gỡ bom">
              {Array.from({ length: hud.totalBombs }, (_, idx) => (
                <span
                  key={idx}
                  className={`h-2 w-2 rounded-full ${
                    idx < hud.bombsDefused
                      ? 'bg-emerald-400'
                      : idx === hud.bombIndex && hud.phase !== 'victory'
                        ? 'bg-amber-400'
                        : 'bg-slate-700'
                  }`}
                />
              ))}
            </div>
          </div>
        </div>

        {/* Center Live Stats */}
        <div className="flex flex-wrap items-center gap-4">
          <div className="flex items-center gap-1.5 text-xs font-bold text-amber-300">
            <Trophy className="h-3.5 w-3.5" />
            <span className="font-mono-num" data-score={hud.score}>
              {hud.score}
            </span>
            <span className="text-slate-400">điểm</span>
          </div>

          <div className="flex items-center gap-1.5 border-l border-slate-700 pl-3 text-xs font-bold text-orange-300">
            <Flame className="h-3.5 w-3.5" />
            <span className="font-mono-num">Combo x{hud.combo}</span>
          </div>

          <div className="hidden items-center gap-1.5 border-l border-slate-700 pl-3 text-xs font-semibold text-rose-300 sm:flex">
            <AlertTriangle className="h-3.5 w-3.5" />
            <span className="font-mono-num">{hud.wrongCuts}</span> lần sai (-{WRONG_WIRE_PENALTY_SECONDS}s)
          </div>
        </div>

        {/* Right Controls */}
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={toggleMute}
            aria-label={soundOn ? 'Tắt âm thanh' : 'Bật âm thanh'}
            title="Âm thanh [M]"
            className="rounded-lg border border-slate-700 bg-slate-800 p-1.5 text-slate-200 transition hover:bg-slate-700"
          >
            {soundOn ? <Volume2 className="h-4 w-4" /> : <VolumeX className="h-4 w-4 text-slate-500" />}
          </button>

          {(hud.phase === 'playing' || hud.phase === 'paused') && (
            <button
              type="button"
              onClick={togglePause}
              aria-label={hud.phase === 'paused' ? 'Tiếp tục' : 'Tạm dừng'}
              title="Tạm dừng [P / Esc]"
              className="rounded-lg border border-slate-700 bg-slate-800 p-1.5 text-slate-200 transition hover:bg-slate-700"
            >
              {hud.phase === 'paused' ? (
                <Play className="h-4 w-4 text-emerald-400" />
              ) : (
                <Pause className="h-4 w-4" />
              )}
            </button>
          )}

          {hud.phase !== 'title' && (
            <button
              type="button"
              onClick={startFreshMission}
              aria-label="Chơi lại"
              title="Chơi lại [R]"
              className="rounded-lg border border-slate-700 bg-slate-800 p-1.5 text-slate-200 transition hover:bg-slate-700"
            >
              <RotateCcw className="h-4 w-4" />
            </button>
          )}
        </div>
      </div>

      {/* Main Bomb Defusal Workbench Stage */}
      <div className="relative overflow-hidden rounded-2xl border-2 border-slate-800 bg-[#0b1220] text-white shadow-xl">
        {/* Industrial Hazard Trim Top Strip */}
        <div
          className="h-2 w-full"
          style={{
            backgroundImage:
              'repeating-linear-gradient(-45deg, #f59e0b 0px, #f59e0b 12px, #1e293b 12px, #1e293b 24px)',
          }}
        />

        {/* Penalty Red Shock Border Flash */}
        {hud.penaltyFlash > 0.05 && (
          <div
            className="pointer-events-none absolute inset-0 z-10 border-4 border-rose-500 bg-rose-600/15"
            style={{ opacity: hud.penaltyFlash }}
          />
        )}

        {/* Defuse Emerald Glow Flash */}
        {hud.defuseFlash > 0.05 && (
          <div
            className="pointer-events-none absolute inset-0 z-10 border-4 border-emerald-400 bg-emerald-500/10"
            style={{ opacity: hud.defuseFlash }}
          />
        )}

        {/* Active Bomb Assembly & 4 Colored Wires */}
        <div className="px-4 py-5 sm:px-7 sm:py-6" style={shakeStyle}>
          {/* Bolted Bomb Core Casing */}
          <div
            className={`mx-auto max-w-4xl rounded-2xl border-2 bg-slate-900 p-4 shadow-2xl transition-colors sm:p-5 ${
              timerUrgency === 'safe'
                ? 'border-emerald-500'
                : timerUrgency === 'critical'
                  ? 'border-rose-500'
                  : timerUrgency === 'warning'
                    ? 'border-amber-500'
                    : 'border-slate-700'
            }`}
          >
            {/* Top Module Row: Topic Plate + Digital 15s LED Countdown */}
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-800 pb-3.5">
              <div className="flex items-center gap-2.5">
                <span
                  className={`h-3 w-3 rounded-full ${
                    timerUrgency === 'safe'
                      ? 'bg-emerald-400'
                      : timerUrgency === 'critical'
                        ? 'animate-ping bg-rose-500'
                        : timerUrgency === 'warning'
                          ? 'bg-amber-400'
                          : 'bg-sky-400'
                  }`}
                />
                <div>
                  <p className="text-[11px] font-extrabold uppercase tracking-[0.18em] text-amber-400">
                    {currentQuestion?.topic || 'Ngữ pháp Tiếng Anh'}
                  </p>
                  <p className="text-xs font-medium text-slate-400">
                    Cắt đúng 1 dây màu để gỡ bom · Cắt sai trừ thẳng {WRONG_WIRE_PENALTY_SECONDS} giây
                  </p>
                </div>
              </div>

              {/* Glowing Digital LED Timer */}
              <div className="relative flex items-center gap-3">
                {hud.penaltyFlash > 0.15 && (
                  <span className="font-mono-num rounded-lg bg-rose-600 px-2.5 py-1 text-xs font-black text-white shadow-md">
                    -{WRONG_WIRE_PENALTY_SECONDS}.0s!
                  </span>
                )}
                <div
                  data-timer={hud.timeLeft.toFixed(1)}
                  className={`flex items-center gap-2 rounded-xl border-2 bg-[#020617] px-4 py-2 ${
                    timerUrgency === 'safe'
                      ? 'border-emerald-500 text-emerald-400'
                      : timerUrgency === 'critical'
                        ? 'border-rose-500 text-rose-400'
                        : timerUrgency === 'warning'
                          ? 'border-amber-500 text-amber-300'
                          : 'border-slate-700 text-emerald-300'
                  }`}
                >
                  <Timer className="h-5 w-5" />
                  <span className="font-mono-num text-2xl font-black tracking-wider sm:text-3xl">
                    {hud.phase === 'defused_transition'
                      ? 'ĐÃ GỠ!'
                      : `${hud.timeLeft.toFixed(1)}s`}
                  </span>
                </div>
              </div>
            </div>

            {/* Countdown Fuse Bar */}
            <div className="mt-3 h-2.5 w-full overflow-hidden rounded-full bg-slate-800">
              <div
                className={`h-full rounded-full transition-[width] duration-75 ${
                  timerUrgency === 'safe'
                    ? 'bg-emerald-400'
                    : timerUrgency === 'critical'
                      ? 'bg-rose-500'
                      : timerUrgency === 'warning'
                        ? 'bg-amber-400'
                        : 'bg-sky-400'
                }`}
                style={{ width: `${hud.phase === 'defused_transition' ? 100 : timePct}%` }}
              />
            </div>

            {/* Fill-in-the-Blank Grammar Sentence Display on Bomb Screen */}
            <div className="mt-4 rounded-xl border border-slate-700/80 bg-[#050b16] px-5 py-4 text-center">
              {currentQuestion ? (
                <p className="text-lg font-extrabold leading-relaxed text-slate-100 sm:text-xl">
                  {formattedPromptParts.hasBlank ? (
                    <>
                      <span>{formattedPromptParts.before}</span>
                      <span
                        className={`mx-1.5 inline-block min-w-[104px] rounded-lg border-2 px-3 py-0.5 align-baseline font-black ${
                          hud.cutCorrectIndex !== null
                            ? 'border-emerald-400 bg-emerald-500/20 text-emerald-300'
                            : 'border-dashed border-amber-400 bg-amber-500/15 text-amber-300'
                        }`}
                      >
                        {hud.cutCorrectIndex !== null
                          ? currentQuestion.options[hud.cutCorrectIndex]
                          : '_____'}
                      </span>
                      <span>{formattedPromptParts.after}</span>
                    </>
                  ) : (
                    currentQuestion.prompt
                  )}
                </p>
              ) : (
                <p className="text-sm text-slate-400">Đang nạp mạch câu hỏi ngữ pháp...</p>
              )}

              {/* Live Feedback Banner (Penalty or Defuse Explanation) */}
              {lastCallout && (
                <div
                  className={`mt-3 inline-flex flex-wrap items-center justify-center gap-2 rounded-lg border px-3 py-1.5 text-xs font-bold ${
                    lastCallout.kind === 'defuse'
                      ? 'border-emerald-500/50 bg-emerald-950/60 text-emerald-300'
                      : 'border-rose-500/50 bg-rose-950/60 text-rose-300'
                  }`}
                >
                  {lastCallout.kind === 'defuse' ? (
                    <CheckCircle2 className="h-4 w-4 shrink-0" />
                  ) : (
                    <Zap className="h-4 w-4 shrink-0" />
                  )}
                  <span>{lastCallout.text}</span>
                  {lastCallout.detail && (
                    <span className="font-medium text-slate-200">— {lastCallout.detail}</span>
                  )}
                </div>
              )}
            </div>
          </div>

          {/* 4 Curved SVG Colored Wires connecting Bomb Core to Wire-Cutter Terminals */}
          <div className="mx-auto max-w-4xl">
            <svg
              viewBox="0 0 800 76"
              className="block h-14 w-full select-none sm:h-16"
              aria-hidden="true"
            >
              {WIRE_SPECS.map((wire, idx) => {
                const startX = 250 + idx * 100;
                const endX = 100 + idx * 200;
                const isWrongCut = hud.cutWrongIndices.includes(idx);
                const isRightCut = hud.cutCorrectIndex === idx;
                const isCut = isWrongCut || isRightCut;
                const isHover = hoveredWire === idx && hud.phase === 'playing' && !isCut;

                // Midpoint split when wire is cut
                const topEndX = startX + (endX - startX) * 0.42;
                const topEndY = 30;
                const botStartX = startX + (endX - startX) * 0.58;
                const botStartY = 48;

                return (
                  <g key={wire.id}>
                    {/* Upper bomb socket pin */}
                    <rect x={startX - 10} y="0" width="20" height="8" rx="3" fill="#475569" />

                    {!isCut ? (
                      <>
                        {isHover && (
                          <path
                            d={`M ${startX} 6 C ${startX} 38, ${endX} 34, ${endX} 74`}
                            fill="none"
                            stroke={wire.glow}
                            strokeWidth="15"
                            strokeLinecap="round"
                          />
                        )}
                        <path
                          d={`M ${startX} 6 C ${startX} 38, ${endX} 34, ${endX} 74`}
                          fill="none"
                          stroke={wire.stroke}
                          strokeWidth={isHover ? 9 : 7}
                          strokeLinecap="round"
                        />
                        {/* Distinct non-hue-only wire insulation stripe pattern */}
                        <path
                          d={`M ${startX} 6 C ${startX} 38, ${endX} 34, ${endX} 74`}
                          fill="none"
                          stroke={wire.stripe}
                          strokeWidth="2.2"
                          strokeDasharray={
                            idx === 0 ? 'none' : idx === 1 ? '10 8' : idx === 2 ? '5 6' : '14 6 3 6'
                          }
                          strokeOpacity={idx === 0 ? 0.35 : 0.75}
                        />
                      </>
                    ) : (
                      <>
                        {/* Snipped upper stub */}
                        <path
                          d={`M ${startX} 6 Q ${startX} 20, ${topEndX} ${topEndY}`}
                          fill="none"
                          stroke={wire.stroke}
                          strokeWidth="6.5"
                          strokeLinecap="round"
                          strokeOpacity={isWrongCut ? 0.5 : 0.9}
                        />
                        {/* Exposed copper spark end */}
                        <circle
                          cx={topEndX}
                          cy={topEndY}
                          r="4"
                          fill={isWrongCut ? '#fb923c' : '#34d399'}
                        />
                        {/* Snipped lower stub */}
                        <path
                          d={`M ${botStartX} ${botStartY} Q ${endX} 58, ${endX} 74`}
                          fill="none"
                          stroke={wire.stroke}
                          strokeWidth="6.5"
                          strokeLinecap="round"
                          strokeOpacity={isWrongCut ? 0.45 : 0.9}
                        />
                        <circle
                          cx={botStartX}
                          cy={botStartY}
                          r="3.5"
                          fill={isWrongCut ? '#f87171' : '#34d399'}
                        />
                      </>
                    )}

                    {/* Lower terminal socket */}
                    <rect x={endX - 11} y="68" width="22" height="8" rx="3" fill={wire.stroke} />
                  </g>
                );
              })}
            </svg>

            {/* 4 Interactive Colored Wire Cutter Answer Terminals */}
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
              {WIRE_SPECS.map((wire, idx) => {
                const optionText = currentQuestion?.options[idx] ?? '—';
                const isRightOption = currentQuestion?.correctIndex === idx;
                const isWrongCut = hud.cutWrongIndices.includes(idx);
                const isRightCut = hud.cutCorrectIndex === idx;
                const isDisabled =
                  hud.phase !== 'playing' || isWrongCut || hud.cutCorrectIndex !== null;

                return (
                  <button
                    key={wire.id}
                    type="button"
                    data-wire-index={idx}
                    data-wire-correct={isRightOption ? 'true' : 'false'}
                    disabled={isDisabled}
                    onMouseEnter={() => setHoveredWire(idx)}
                    onMouseLeave={() => setHoveredWire((prev) => (prev === idx ? null : prev))}
                    onClick={() => handleCutWire(idx)}
                    className={`group relative flex min-h-[92px] flex-col justify-between rounded-xl border-2 p-3.5 text-left transition ${
                      isRightCut
                        ? 'border-emerald-400 bg-emerald-950/80 text-emerald-100'
                        : isWrongCut
                          ? 'border-rose-800/70 bg-slate-900/50 text-slate-500 opacity-65'
                          : 'border-slate-700 bg-slate-900 text-white hover:-translate-y-0.5 hover:border-white/70 hover:bg-slate-800'
                    }`}
                    style={
                      !isWrongCut && !isRightCut
                        ? { borderTopWidth: '5px', borderTopColor: wire.stroke }
                        : undefined
                    }
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span
                        className="font-mono-num inline-flex items-center gap-1.5 whitespace-nowrap rounded-md px-2 py-0.5 text-[11px] font-black text-slate-950"
                        style={{ backgroundColor: isWrongCut ? '#64748b' : wire.stroke }}
                      >
                        {wire.letter} · {wire.label}
                      </span>
                      <span className="inline-flex items-center gap-1 text-[11px] font-bold text-slate-400 group-hover:text-amber-300">
                        {isRightCut ? (
                          <CheckCircle2 className="h-4 w-4 text-emerald-400" />
                        ) : isWrongCut ? (
                          <span className="text-rose-400">-{WRONG_WIRE_PENALTY_SECONDS}s</span>
                        ) : (
                          <>
                            <Scissors className="h-3.5 w-3.5" />
                            <span>Cắt</span>
                          </>
                        )}
                      </span>
                    </div>

                    <p
                      className={`mt-2.5 text-base font-extrabold leading-snug ${
                        isWrongCut ? 'line-through' : ''
                      }`}
                    >
                      {optionText}
                    </p>
                  </button>
                );
              })}
            </div>
          </div>
        </div>

        {/* Industrial Hazard Trim Bottom Strip */}
        <div
          className="h-2 w-full"
          style={{
            backgroundImage:
              'repeating-linear-gradient(-45deg, #f59e0b 0px, #f59e0b 12px, #1e293b 12px, #1e293b 24px)',
          }}
        />

        {/* Title Screen Overlay (solid scrim, zero backdrop-blur) */}
        {hud.phase === 'title' && (
          <div className="absolute inset-0 z-20 flex flex-col items-center justify-center bg-slate-950/88 px-6 text-center text-white">
            <GrammarBombCrestSvg className="h-20 w-20 drop-shadow-md" />
            <p className="mt-2 text-xs font-bold uppercase tracking-[0.2em] text-amber-400">
              Grammar Bomb · {TOTAL_BOMBS_PER_MISSION} Quả Bom · {BOMB_INITIAL_SECONDS} Giây
            </p>
            <h2 className="mt-1 text-3xl font-black tracking-tight text-white sm:text-4xl">
              Gỡ Bom Ngữ Pháp
            </h2>
            <p className="mt-2 max-w-lg text-sm leading-relaxed text-slate-200">
              Giải nhanh câu điền khuyết ngữ pháp trên quả bom đếm ngược{' '}
              <strong className="text-amber-300">{BOMB_INITIAL_SECONDS} giây</strong>: cắt đúng dây màu để gỡ bom và ghi điểm, cắt sai bị{' '}
              <strong className="text-rose-400">trừ thẳng {WRONG_WIRE_PENALTY_SECONDS} giây</strong> — hoàn thành nhận thưởng{' '}
              <strong className="text-emerald-300">XP & Xu nuôi Linh thú</strong>.
            </p>

            <div className="mt-5">
              <button
                type="button"
                data-start="true"
                onClick={startFreshMission}
                className="inline-flex items-center gap-2 rounded-xl bg-amber-400 px-7 py-3 text-sm font-black text-slate-950 shadow-lg transition hover:bg-amber-300"
              >
                <Scissors className="h-4 w-4" />
                Bắt đầu Gỡ Bom
              </button>
            </div>

            <div className="mt-4 flex flex-wrap items-center justify-center gap-4 text-xs font-semibold text-slate-300">
              <span>Phím tắt: [A–D] hoặc [1–4] Cắt dây</span>
              <span>·</span>
              <span>[P / Esc] Tạm dừng</span>
              {bestStats.bestScore > 0 && (
                <>
                  <span>·</span>
                  <span className="font-mono-num text-amber-300">
                    Kỷ lục: {bestStats.bestScore} điểm ({bestStats.bestDefused}/{TOTAL_BOMBS_PER_MISSION} bom)
                  </span>
                </>
              )}
            </div>
          </div>
        )}

        {/* Pause Overlay */}
        {hud.phase === 'paused' && (
          <div className="absolute inset-0 z-20 flex flex-col items-center justify-center bg-slate-950/90 px-6 text-center text-white">
            <p className="text-xs font-bold uppercase tracking-[0.2em] text-amber-300">
              Đang tạm dừng
            </p>
            <h3 className="mt-1 text-2xl font-black">Đồng hồ đếm ngược đã khóa tạm</h3>
            <p className="mt-1 font-mono-num text-xs text-slate-300">
              Bom {hud.bombIndex + 1}/{hud.totalBombs} · Còn {hud.timeLeft.toFixed(1)}s · {hud.score} điểm
            </p>
            <div className="mt-5 flex flex-wrap items-center justify-center gap-3">
              <button
                type="button"
                onClick={togglePause}
                className="inline-flex items-center gap-2 rounded-xl bg-emerald-500 px-6 py-2.5 text-sm font-black text-slate-950 transition hover:bg-emerald-400"
              >
                <Play className="h-4 w-4 fill-slate-950" />
                Tiếp tục gỡ bom
              </button>
              <button
                type="button"
                onClick={handleFinishEarly}
                className="inline-flex items-center gap-2 rounded-xl bg-amber-400 px-4 py-2.5 text-sm font-black text-slate-950 transition hover:bg-amber-300"
              >
                <Sparkles className="h-4 w-4" />
                Tổng kết & Nhận thưởng
              </button>
              <button
                type="button"
                onClick={startFreshMission}
                className="inline-flex items-center gap-2 rounded-xl border border-slate-600 bg-slate-800 px-4 py-2.5 text-sm font-bold text-white transition hover:bg-slate-700"
              >
                <RotateCcw className="h-4 w-4" />
                Chơi lại
              </button>
            </div>
          </div>
        )}

        {/* Victory / Detonation / Early Finish Outcome Modal */}
        {(hud.phase === 'victory' || hud.phase === 'detonated') && (
          <div
            data-outcome={hud.phase}
            className="absolute inset-0 z-20 flex items-center justify-center bg-slate-950/90 p-4 text-white"
          >
            <div className="w-full max-w-lg rounded-2xl border border-slate-700 bg-slate-900 p-6 text-center shadow-2xl">
              <p
                className={`text-xs font-extrabold uppercase tracking-[0.2em] ${
                  hud.phase === 'victory'
                    ? 'text-emerald-400'
                    : hud.endedEarly
                      ? 'text-amber-300'
                      : 'text-rose-400'
                }`}
              >
                {hud.phase === 'victory'
                  ? 'Gỡ sạch 100% bom ngữ pháp!'
                  : hud.endedEarly
                    ? 'Tổng kết nhiệm vụ'
                    : 'Bom đã phát nổ!'}
              </p>
              <h3 className="mt-1 text-2xl font-black text-white">
                {finalReward?.rankLabel ||
                  (hud.phase === 'victory' ? 'Chuyên Gia Ngữ Pháp' : 'Thử lại lần nữa nhé!')}
              </h3>

              {/* Mission Stats */}
              <div className="mt-4 grid grid-cols-4 gap-2 rounded-xl border border-slate-800 bg-slate-950/75 p-3 text-center">
                <div>
                  <p className="text-[10px] font-bold uppercase text-slate-400">Bom gỡ</p>
                  <p className="font-mono-num text-base font-black text-emerald-400">
                    {hud.bombsDefused}/{hud.totalBombs}
                  </p>
                </div>
                <div>
                  <p className="text-[10px] font-bold uppercase text-slate-400">Combo max</p>
                  <p className="font-mono-num text-base font-black text-amber-300">
                    x{hud.bestCombo}
                  </p>
                </div>
                <div>
                  <p className="text-[10px] font-bold uppercase text-slate-400">Cắt sai</p>
                  <p className="font-mono-num text-base font-black text-rose-400">
                    {hud.wrongCuts}
                  </p>
                </div>
                <div>
                  <p className="text-[10px] font-bold uppercase text-slate-400">Điểm số</p>
                  <p className="font-mono-num text-base font-black text-sky-400">{hud.score}</p>
                </div>
              </div>

              {/* Vườn Linh Thú Reward Credit */}
              <div className="mt-4 rounded-xl border border-amber-500/40 bg-amber-950/40 p-3.5">
                <p className="flex items-center justify-center gap-1.5 text-xs font-bold uppercase tracking-wider text-amber-300">
                  <Sparkles className="h-4 w-4" />
                  Đã gửi thưởng về Vườn Linh Thú
                </p>
                <div className="mt-2 flex items-center justify-center gap-6">
                  <span className="font-mono-num text-lg font-black text-blue-300">
                    +{finalReward?.xp ?? 0} XP Linh thú
                  </span>
                  <span className="font-mono-num inline-flex items-center gap-1 text-lg font-black text-amber-300">
                    <Coins className="h-4 w-4" />+{finalReward?.coins ?? 0} xu
                  </span>
                </div>
              </div>

              <div className="mt-5 flex flex-wrap items-center justify-center gap-3">
                <button
                  type="button"
                  data-start="true"
                  onClick={startFreshMission}
                  className="inline-flex items-center gap-2 rounded-xl bg-amber-400 px-5 py-2.5 text-sm font-black text-slate-950 transition hover:bg-amber-300"
                >
                  <RotateCcw className="h-4 w-4" />
                  Chơi lại
                </button>
                <button
                  type="button"
                  onClick={onOpenCompanion}
                  className="inline-flex items-center gap-2 rounded-xl bg-blue-600 px-5 py-2.5 text-sm font-bold text-white transition hover:bg-blue-500"
                >
                  <Sparkles className="h-4 w-4" />
                  Vào Vườn Linh Thú
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
