import { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  Coins,
  Gamepad2,
  Hammer,
  Scissors,
  Shield,
  Sparkles,
  Swords,
  Timer,
  Trophy,
} from 'lucide-react';
import type { AppState } from '../types';
import { buildDefenseQuestionPool, TOTAL_WAVES } from '../lib/knowledgeDefense';
import {
  BOMB_INITIAL_SECONDS,
  buildGrammarBombPool,
  TOTAL_BOMBS_PER_MISSION,
  WRONG_WIRE_PENALTY_SECONDS,
} from '../lib/grammarBomb';
import { sfx } from '../lib/audio';
import {
  KnowledgeDefenseCrestSvg,
  KnowledgeDefenseGame,
  loadDefenseBest,
} from './KnowledgeDefenseGame';
import {
  GrammarBombCrestSvg,
  GrammarBombGame,
  loadGrammarBombBest,
} from './GrammarBombGame';

interface GamesHubViewProps {
  state: AppState;
  onFinishGame: (xp: number, coins: number) => void;
  onOpenCompanion: () => void;
}

type ActiveGameId = null | 'knowledge-defense' | 'grammar-bomb';

export function GamesHubView({
  state,
  onFinishGame,
  onOpenCompanion,
}: GamesHubViewProps) {
  const [activeGame, setActiveGame] = useState<ActiveGameId>(() => {
    if (typeof window !== 'undefined') {
      const params = new URLSearchParams(window.location.search);
      if (params.get('autostart') === '1') {
        const requested = params.get('game');
        return requested === 'grammar-bomb' ? 'grammar-bomb' : 'knowledge-defense';
      }
    }
    return null;
  });

  const [autoStartGame, setAutoStartGame] = useState<boolean>(() => {
    if (typeof window !== 'undefined') {
      const params = new URLSearchParams(window.location.search);
      return params.get('autostart') === '1';
    }
    return false;
  });

  const defenseBest = useMemo(() => loadDefenseBest(), [activeGame]);
  const bombBest = useMemo(() => loadGrammarBombBest(), [activeGame]);

  const defensePoolCount = useMemo(
    () => buildDefenseQuestionPool(state.vocabSets, state.questionBank, 1).length,
    [state.vocabSets, state.questionBank],
  );
  const bombPoolCount = useMemo(
    () => buildGrammarBombPool(state.questionBank, 1).length,
    [state.questionBank],
  );

  useEffect(() => {
    if (activeGame === null) {
      delete document.body.dataset.state;
    }
  }, [activeGame]);

  if (activeGame === 'knowledge-defense') {
    return (
      <KnowledgeDefenseGame
        state={state}
        autoStart={autoStartGame}
        onBackToHub={() => {
          sfx.pop();
          setAutoStartGame(false);
          setActiveGame(null);
        }}
        onFinishGame={onFinishGame}
        onOpenCompanion={onOpenCompanion}
      />
    );
  }

  if (activeGame === 'grammar-bomb') {
    return (
      <GrammarBombGame
        state={state}
        autoStart={autoStartGame}
        onBackToHub={() => {
          sfx.pop();
          setAutoStartGame(false);
          setActiveGame(null);
        }}
        onFinishGame={onFinishGame}
        onOpenCompanion={onOpenCompanion}
      />
    );
  }

  return (
    <div className="space-y-6">
      {/* Header */}
      <header className="flex flex-wrap items-end justify-between gap-4 border-b border-slate-200 pb-4 dark:border-slate-800">
        <div>
          <p className="text-xs font-bold uppercase tracking-wider text-blue-600 dark:text-blue-400">
            Học qua trò chơi · Nuôi dưỡng Linh thú
          </p>
          <h1 className="mt-1 flex items-center gap-2.5 text-2xl font-black tracking-tight text-slate-900 sm:text-3xl dark:text-white">
            <Gamepad2 className="h-7 w-7 text-blue-600 dark:text-blue-400" />
            Games Tri Thức
          </h1>
          <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
            Vận dụng từ vựng và ngữ pháp đã học để chinh phục các trò chơi chiến thuật và kiếm XP, xu chăm sóc Vườn Linh Thú.
          </p>
        </div>

        <button
          type="button"
          onClick={onOpenCompanion}
          className="inline-flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-4 py-2 text-xs font-bold text-slate-800 transition hover:bg-slate-50 dark:border-slate-700 dark:bg-[#161B22] dark:text-slate-100 dark:hover:bg-slate-800"
        >
          <Sparkles className="h-4 w-4 text-amber-500" />
          Vườn Linh Thú ({state.coins} xu)
        </button>
      </header>

      {/* 2-Game Catalog Stack */}
      <div className="space-y-5">
        {/* Game #1: Thủ Thành Tri Thức (Knowledge Defense) */}
        <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-xs dark:border-slate-800 dark:bg-[#161B22]">
          <div className="grid grid-cols-1 lg:grid-cols-12">
            <div className="relative flex flex-col items-center justify-center bg-[#1b4332] px-6 py-7 text-center text-white lg:col-span-4">
              <KnowledgeDefenseCrestSvg className="h-20 w-20 drop-shadow-lg" />
              <p className="mt-3 text-[11px] font-bold uppercase tracking-[0.2em] text-amber-300">
                Tower Defense · Game #1
              </p>
              <h2 className="mt-1 text-2xl font-black tracking-tight text-white">
                Thủ Thành Tri Thức
              </h2>
              <p className="mt-0.5 text-xs font-medium text-emerald-200">
                Knowledge Defense
              </p>

              <div className="mt-4 flex items-center gap-4 border-t border-white/15 pt-3.5 text-xs font-semibold text-emerald-100">
                <span className="font-mono-num">{TOTAL_WAVES} đợt quái</span>
                <span>·</span>
                <span className="font-mono-num">3 loại tháp</span>
                <span>·</span>
                <span className="font-mono-num">{defensePoolCount} câu</span>
              </div>
            </div>

            <div className="flex flex-col justify-between p-6 lg:col-span-8">
              <div className="space-y-4">
                <div>
                  <h3 className="text-lg font-extrabold text-slate-900 dark:text-white">
                    Bảo vệ Thành Trì bằng sức mạnh Từ vựng & Ngữ pháp
                  </h3>
                  <p className="mt-1 text-sm leading-relaxed text-slate-600 dark:text-slate-400">
                    Quái vật tiến dần theo từng đợt. Trả lời đúng 3 câu Từ vựng / Ngữ pháp liên tiếp để xây hoặc nâng cấp tháp phòng thủ và nhận điểm thưởng nuôi linh thú.
                  </p>
                </div>

                <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                  <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3 dark:border-slate-800 dark:bg-slate-900/50">
                    <div className="flex items-center gap-1.5 text-xs font-extrabold text-slate-900 dark:text-white">
                      <Swords className="h-4 w-4 text-blue-600 dark:text-blue-400" />
                      1. Chuỗi 3 câu đúng
                    </div>
                    <p className="mt-1 text-xs text-slate-600 dark:text-slate-400">
                      Đúng 3 câu liên tiếp mở khóa 1 Điểm Xây Tháp.
                    </p>
                  </div>

                  <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3 dark:border-slate-800 dark:bg-slate-900/50">
                    <div className="flex items-center gap-1.5 text-xs font-extrabold text-slate-900 dark:text-white">
                      <Hammer className="h-4 w-4 text-amber-600 dark:text-amber-400" />
                      2. Xây & Nâng cấp
                    </div>
                    <p className="mt-1 text-xs text-slate-600 dark:text-slate-400">
                      Cung Tiễn, Băng Giá, Pháo Nổ nâng cấp tới Lv.3.
                    </p>
                  </div>

                  <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3 dark:border-slate-800 dark:bg-slate-900/50">
                    <div className="flex items-center gap-1.5 text-xs font-extrabold text-slate-900 dark:text-white">
                      <Sparkles className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
                      3. Nuôi Linh thú
                    </div>
                    <p className="mt-1 text-xs text-slate-600 dark:text-slate-400">
                      Cuối trận tự động cộng XP và xu về Vườn Linh Thú.
                    </p>
                  </div>
                </div>
              </div>

              <div className="mt-5 flex flex-wrap items-center justify-between gap-4 border-t border-slate-100 pt-4 dark:border-slate-800">
                <div className="flex flex-wrap items-center gap-4 text-xs font-bold">
                  <span className="inline-flex items-center gap-1.5 text-amber-700 dark:text-amber-400">
                    <Coins className="h-4 w-4" />
                    Thưởng: +15 đến +220 XP & xu
                  </span>
                  {defenseBest.bestScore > 0 && (
                    <span className="font-mono-num inline-flex items-center gap-1.5 text-slate-600 dark:text-slate-300">
                      <Trophy className="h-4 w-4 text-amber-500" />
                      Kỷ lục: {defenseBest.bestScore} điểm · Đợt {defenseBest.bestWave}/{TOTAL_WAVES}
                    </span>
                  )}
                </div>

                <button
                  type="button"
                  onClick={() => {
                    sfx.pop();
                    setAutoStartGame(false);
                    setActiveGame('knowledge-defense');
                  }}
                  className="inline-flex items-center gap-2 rounded-xl bg-blue-600 px-5 py-2.5 text-sm font-black text-white shadow-xs transition hover:bg-blue-700"
                >
                  <Shield className="h-4 w-4" />
                  Vào Thủ Thành Tri Thức
                  <ArrowRight className="h-4 w-4" />
                </button>
              </div>
            </div>
          </div>
        </section>

        {/* Game #2: Gỡ Bom Ngữ Pháp (Grammar Bomb) */}
        <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-xs dark:border-slate-800 dark:bg-[#161B22]">
          <div className="grid grid-cols-1 lg:grid-cols-12">
            <div className="relative flex flex-col items-center justify-center bg-[#0f172a] px-6 py-7 text-center text-white lg:col-span-4">
              <GrammarBombCrestSvg className="h-20 w-20 drop-shadow-lg" />
              <p className="mt-3 text-[11px] font-bold uppercase tracking-[0.2em] text-amber-400">
                Phản Xạ Ngữ Pháp · Game #2
              </p>
              <h2 className="mt-1 text-2xl font-black tracking-tight text-white">
                Gỡ Bom Ngữ Pháp
              </h2>
              <p className="mt-0.5 text-xs font-medium text-amber-200">
                Grammar Bomb
              </p>

              <div className="mt-4 flex items-center gap-4 border-t border-white/15 pt-3.5 text-xs font-semibold text-slate-200">
                <span className="font-mono-num">{TOTAL_BOMBS_PER_MISSION} quả bom</span>
                <span>·</span>
                <span className="font-mono-num">{BOMB_INITIAL_SECONDS}s / bom</span>
                <span>·</span>
                <span className="font-mono-num">{bombPoolCount} câu</span>
              </div>
            </div>

            <div className="flex flex-col justify-between p-6 lg:col-span-8">
              <div className="space-y-4">
                <div>
                  <h3 className="text-lg font-extrabold text-slate-900 dark:text-white">
                    Cắt đúng dây màu trong {BOMB_INITIAL_SECONDS} giây trước khi bom phát nổ
                  </h3>
                  <p className="mt-1 text-sm leading-relaxed text-slate-600 dark:text-slate-400">
                    Mỗi quả bom mang một câu điền khuyết ngữ pháp (chia thì, giới từ, mệnh đề quan hệ, V-ing/to-V...) cùng 4 dây màu ứng với 4 đáp án. Bình tĩnh cắt đúng dây để ghi điểm cao!
                  </p>
                </div>

                <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                  <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3 dark:border-slate-800 dark:bg-slate-900/50">
                    <div className="flex items-center gap-1.5 text-xs font-extrabold text-slate-900 dark:text-white">
                      <Timer className="h-4 w-4 text-blue-600 dark:text-blue-400" />
                      1. Đếm ngược {BOMB_INITIAL_SECONDS} giây
                    </div>
                    <p className="mt-1 text-xs text-slate-600 dark:text-slate-400">
                      Cắt đúng dây màu: gỡ bom ngay và nhận điểm thưởng tốc độ.
                    </p>
                  </div>

                  <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3 dark:border-slate-800 dark:bg-slate-900/50">
                    <div className="flex items-center gap-1.5 text-xs font-extrabold text-slate-900 dark:text-white">
                      <AlertTriangle className="h-4 w-4 text-rose-600 dark:text-rose-400" />
                      2. Sai trừ thẳng {WRONG_WIRE_PENALTY_SECONDS} giây
                    </div>
                    <p className="mt-1 text-xs text-slate-600 dark:text-slate-400">
                      Cắt nhầm dây bị trừ ngay {WRONG_WIRE_PENALTY_SECONDS}s — hãy cẩn thận kẻo bom nổ!
                    </p>
                  </div>

                  <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3 dark:border-slate-800 dark:bg-slate-900/50">
                    <div className="flex items-center gap-1.5 text-xs font-extrabold text-slate-900 dark:text-white">
                      <Sparkles className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
                      3. Nuôi Linh thú
                    </div>
                    <p className="mt-1 text-xs text-slate-600 dark:text-slate-400">
                      Hoàn thành tự động cộng XP và xu vào Vườn Linh Thú & Lò Ấp Trứng.
                    </p>
                  </div>
                </div>
              </div>

              <div className="mt-5 flex flex-wrap items-center justify-between gap-4 border-t border-slate-100 pt-4 dark:border-slate-800">
                <div className="flex flex-wrap items-center gap-4 text-xs font-bold">
                  <span className="inline-flex items-center gap-1.5 text-amber-700 dark:text-amber-400">
                    <Coins className="h-4 w-4" />
                    Thưởng: +15 đến +240 XP & xu
                  </span>
                  {bombBest.bestScore > 0 && (
                    <span className="font-mono-num inline-flex items-center gap-1.5 text-slate-600 dark:text-slate-300">
                      <Trophy className="h-4 w-4 text-amber-500" />
                      Kỷ lục: {bombBest.bestScore} điểm · {bombBest.bestDefused}/{TOTAL_BOMBS_PER_MISSION} bom
                    </span>
                  )}
                </div>

                <button
                  type="button"
                  onClick={() => {
                    sfx.pop();
                    setAutoStartGame(false);
                    setActiveGame('grammar-bomb');
                  }}
                  className="inline-flex items-center gap-2 rounded-xl bg-amber-500 px-5 py-2.5 text-sm font-black text-slate-950 shadow-xs transition hover:bg-amber-400"
                >
                  <Scissors className="h-4 w-4" />
                  Vào Gỡ Bom Ngữ Pháp
                  <ArrowRight className="h-4 w-4" />
                </button>
              </div>
            </div>
          </div>
        </section>
      </div>
    </div>
  );
}
