import { useEffect, useMemo, useState } from 'react';
import { Clock, Flame, Play, RotateCcw, Trophy, Users } from 'lucide-react';
import type { AppState, QuestionBankItem } from '../types';
import { SKILL_SHORT_LABELS } from '../lib/engine';
import { sfx } from '../lib/audio';

interface ClassArenaViewProps {
  state: AppState;
  onFinishArena: (xp: number, coins: number, rank: number) => void;
}

const OPTION_STYLES: Record<'A' | 'B' | 'C' | 'D', { bg: string; shape: string }> = {
  A: { bg: 'bg-rose-600 hover:bg-rose-700', shape: '▲' },
  B: { bg: 'bg-blue-600 hover:bg-blue-700', shape: '◆' },
  C: { bg: 'bg-amber-500 hover:bg-amber-600', shape: '●' },
  D: { bg: 'bg-emerald-600 hover:bg-emerald-700', shape: '■' },
};

export function ClassArenaView({ state, onFinishArena }: ClassArenaViewProps) {
  const [phase, setPhase] = useState<'lobby' | 'playing' | 'podium'>('lobby');
  const [topicFilter, setTopicFilter] = useState<string>('all');
  const [roundIdx, setRoundIdx] = useState(0);
  const [timeLeft, setTimeLeft] = useState(20);
  const [picked, setPicked] = useState<'A' | 'B' | 'C' | 'D' | null>(null);
  const [myScore, setMyScore] = useState(0);
  const [streak, setStreak] = useState(0);
  const [correctCount, setCorrectCount] = useState(0);
  const [botScores, setBotScores] = useState<Record<string, number>>({});

  const mcqPool = useMemo(() => {
    const all = state.questionBank.filter((q) => q.type === 'mcq' && q.options);
    const filtered = topicFilter === 'all' ? all : all.filter((q) => q.topic === topicFilter);
    return filtered.slice(0, 6);
  }, [state.questionBank, topicFilter]);

  const rivals = useMemo(
    () => state.students.filter((s) => s.id !== 'stu-me').slice(0, 4),
    [state.students],
  );

  const currentQuestion: QuestionBankItem | undefined = mcqPool[roundIdx];

  useEffect(() => {
    if (phase !== 'playing' || picked !== null) return;
    if (timeLeft <= 0) {
      handleSelectAnswer(null);
      return;
    }
    const id = window.setInterval(() => setTimeLeft((t) => t - 1), 1000);
    return () => window.clearInterval(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [phase, timeLeft, picked]);

  const startArena = () => {
    sfx.pop();
    setRoundIdx(0);
    setMyScore(0);
    setStreak(0);
    setCorrectCount(0);
    setPicked(null);
    setTimeLeft(20);
    const initBots: Record<string, number> = {};
    rivals.forEach((r) => {
      initBots[r.id] = 0;
    });
    setBotScores(initBots);
    setPhase('playing');
  };

  const handleSelectAnswer = (letter: 'A' | 'B' | 'C' | 'D' | null) => {
    if (picked !== null || !currentQuestion) return;
    const isCorrect = letter !== null && letter === currentQuestion.answer;
    setPicked(letter || 'A');

    let nextMyScore = myScore;
    if (isCorrect) {
      sfx.correct();
      const speedBonus = timeLeft * 25;
      const streakBonus = streak * 120;
      nextMyScore = myScore + 500 + speedBonus + streakBonus;
      setMyScore(nextMyScore);
      setStreak((s) => s + 1);
      setCorrectCount((c) => c + 1);
    } else {
      sfx.wrong();
      setStreak(0);
    }

    // Update simulated classmate scores deterministically
    const nextBots: Record<string, number> = { ...botScores };
    rivals.forEach((r, idx) => {
      const botCorrect = (roundIdx + idx) % 3 !== 0;
      if (botCorrect) {
        nextBots[r.id] = (nextBots[r.id] || 0) + 520 + ((idx * 97 + roundIdx * 43) % 320);
      }
    });
    setBotScores(nextBots);

    window.setTimeout(() => {
      if (roundIdx + 1 >= mcqPool.length) {
        const board = [
          { id: 'stu-me', score: nextMyScore },
          ...rivals.map((r) => ({ id: r.id, score: nextBots[r.id] || 0 })),
        ].sort((a, b) => b.score - a.score);
        const rank = board.findIndex((b) => b.id === 'stu-me') + 1;
        const earnedXp = 25 + (rank === 1 ? 25 : rank === 2 ? 15 : 10);
        const earnedCoins = 12 + (rank === 1 ? 20 : rank === 2 ? 12 : 6);
        sfx.complete();
        onFinishArena(earnedXp, earnedCoins, rank);
        setPhase('podium');
      } else {
        setRoundIdx((r) => r + 1);
        setPicked(null);
        setTimeLeft(20);
      }
    }, 1000);
  };

  const leaderboard = useMemo(() => {
    return [
      { id: 'stu-me', name: state.studentName, score: myScore, isMe: true },
      ...rivals.map((r) => ({
        id: r.id,
        name: r.name,
        score: botScores[r.id] || 0,
        isMe: false,
      })),
    ].sort((a, b) => b.score - a.score);
  }, [state.studentName, myScore, rivals, botScores]);

  if (phase === 'lobby') {
    return (
      <div className="space-y-6">
        <div className="rounded-2xl border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-[#161B22]">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div>
              <p className="text-xs font-semibold uppercase tracking-wider text-blue-600 dark:text-blue-400">
                Đấu trường tốc độ lớp 10A1
              </p>
              <h1 className="mt-1 text-2xl font-extrabold text-slate-900 dark:text-white">
                Đấu Trường Trắc Nghiệm Trực Tuyến
              </h1>
              <p className="mt-1 max-w-2xl text-sm text-slate-600 dark:text-slate-400">
                Trả lời nhanh 6 câu hỏi tiếng Anh cùng các bạn trong lớp. Trả lời càng sớm điểm càng cao, giữ chuỗi đúng liên tiếp để nhân thưởng combo.
              </p>
            </div>
            <button
              type="button"
              onClick={startArena}
              disabled={mcqPool.length === 0}
              className="inline-flex items-center gap-2 rounded-xl bg-blue-600 px-6 py-3 text-sm font-extrabold text-white hover:bg-blue-700"
            >
              <Play className="h-4 w-4 fill-current" />
              Vào trận ngay ({mcqPool.length} câu)
            </button>
          </div>

          {/* Topic Selection */}
          <div className="mt-6 border-t border-slate-100 pt-5 dark:border-slate-800">
            <p className="text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
              Chọn bộ câu hỏi thi đấu
            </p>
            <div className="mt-3 flex flex-wrap gap-2">
              {[
                { id: 'all', label: 'Tổng hợp toàn lớp' },
                { id: 'Grammar & Tenses', label: 'Ngữ pháp & Thì' },
                { id: 'Vocabulary & Collocations', label: 'Từ vựng & Collocations' },
                { id: 'Communication & Everyday English', label: 'Giao tiếp thực tế' },
              ].map((t) => (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => setTopicFilter(t.id)}
                  className={`rounded-xl border px-4 py-2 text-xs font-bold transition ${
                    topicFilter === t.id
                      ? 'border-blue-600 bg-blue-50 text-blue-700 dark:border-blue-500 dark:bg-blue-950/60 dark:text-blue-300'
                      : 'border-slate-200 text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800'
                  }`}
                >
                  {t.label}
                </button>
              ))}
            </div>
          </div>

          {/* Lobby Classmates */}
          <div className="mt-6 border-t border-slate-100 pt-5 dark:border-slate-800">
            <div className="flex items-center gap-2 text-xs font-bold text-slate-600 dark:text-slate-300">
              <Users className="h-4 w-4 text-blue-600 dark:text-blue-400" />
              Đang sẵn sàng trong phòng ({rivals.length + 1} thí sinh)
            </div>
            <div className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-5">
              <div className="rounded-xl border border-blue-200 bg-blue-50/70 p-3 dark:border-blue-900 dark:bg-blue-950/40">
                <p className="text-xs font-extrabold text-blue-700 dark:text-blue-300">{state.studentName}</p>
                <p className="text-[11px] text-slate-500 dark:text-slate-400">Bạn · Sẵn sàng</p>
              </div>
              {rivals.map((r) => (
                <div
                  key={r.id}
                  className="rounded-xl border border-slate-200 bg-slate-50/70 p-3 dark:border-slate-800 dark:bg-slate-900/50"
                >
                  <p className="text-xs font-bold text-slate-900 dark:text-white">{r.name}</p>
                  <p className="font-mono-num text-[11px] text-slate-500 dark:text-slate-400">
                    {r.weeklyXp} XP tuần
                  </p>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
    );
  }

  if (phase === 'podium') {
    const myRank = leaderboard.findIndex((p) => p.isMe) + 1;
    return (
      <div className="rounded-2xl border border-slate-200 bg-white p-6 text-center dark:border-slate-800 dark:bg-[#161B22]">
        <Trophy className="mx-auto h-12 w-12 text-amber-500" />
        <p className="mt-2 text-xs font-bold uppercase tracking-wider text-blue-600 dark:text-blue-400">
          Kết thúc trận đấu
        </p>
        <h2 className="mt-1 text-3xl font-extrabold text-slate-900 dark:text-white">
          Bạn xếp hạng #{myRank} toàn phòng!
        </h2>
        <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
          Trả lời đúng <strong className="font-mono-num text-slate-900 dark:text-white">{correctCount}/{mcqPool.length}</strong> câu · Tổng{' '}
          <strong className="font-mono-num text-blue-600 dark:text-blue-400">{myScore} điểm</strong>
        </p>

        {/* 3-Tier Podium */}
        <div className="mx-auto mt-8 grid max-w-xl grid-cols-3 items-end gap-3">
          {[leaderboard[1], leaderboard[0], leaderboard[2]].map((entry, idx) => {
            if (!entry) return <div key={idx} />;
            const rankNum = idx === 0 ? 2 : idx === 1 ? 1 : 3;
            const heights = { 1: 'h-36 bg-amber-500 text-white', 2: 'h-28 bg-slate-200 text-slate-900 dark:bg-slate-700 dark:text-white', 3: 'h-24 bg-orange-200 text-orange-950 dark:bg-orange-950/70 dark:text-orange-200' };
            return (
              <div key={entry.id} className="flex flex-col items-center">
                <p className="mb-2 text-xs font-extrabold text-slate-900 dark:text-white line-clamp-1">
                  {entry.name}
                </p>
                <div className={`flex w-full flex-col items-center justify-center rounded-t-2xl p-3 ${heights[rankNum as 1 | 2 | 3]}`}>
                  <span className="font-mono-num text-2xl font-extrabold">#{rankNum}</span>
                  <span className="font-mono-num text-xs font-bold opacity-90">{entry.score} đ</span>
                </div>
              </div>
            );
          })}
        </div>

        <div className="mt-8 flex justify-center gap-3">
          <button
            type="button"
            onClick={startArena}
            className="inline-flex items-center gap-1.5 rounded-xl bg-blue-600 px-5 py-2.5 text-sm font-bold text-white hover:bg-blue-700"
          >
            <RotateCcw className="h-4 w-4" />
            Đấu trận mới
          </button>
          <button
            type="button"
            onClick={() => setPhase('lobby')}
            className="rounded-xl border border-slate-200 px-5 py-2.5 text-sm font-bold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
          >
            Về sảnh chờ
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
      {/* Main Arena Question */}
      <div className="space-y-5 lg:col-span-8">
        <div className="rounded-2xl border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-[#161B22]">
          <div className="flex items-center justify-between text-xs font-bold">
            <span className="text-slate-500 dark:text-slate-400">
              Câu <span className="font-mono-num text-slate-900 dark:text-white">{roundIdx + 1}/{mcqPool.length}</span> ·{' '}
              {currentQuestion ? SKILL_SHORT_LABELS[currentQuestion.topic] || currentQuestion.topic : ''}
            </span>
            <div className="flex items-center gap-4">
              <span className="font-mono-num inline-flex items-center gap-1 text-amber-600 dark:text-amber-400">
                <Flame className="h-4 w-4" />
                Chuỗi x{streak}
              </span>
              <span
                className={`font-mono-num inline-flex items-center gap-1 text-base ${
                  timeLeft <= 6 ? 'text-rose-600 dark:text-rose-400' : 'text-blue-600 dark:text-blue-400'
                }`}
              >
                <Clock className="h-4 w-4" />
                {timeLeft}s
              </span>
            </div>
          </div>

          {/* Timer Bar */}
          <div className="mt-3 h-2 overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
            <div
              className={`h-full transition-all duration-700 ${timeLeft <= 6 ? 'bg-rose-500' : 'bg-blue-600'}`}
              style={{ width: `${(timeLeft / 20) * 100}%` }}
            />
          </div>

          {currentQuestion && (
            <>
              <div className="mt-6 rounded-xl bg-slate-50 p-6 text-center dark:bg-slate-900/70">
                <h2 className="text-lg font-extrabold leading-relaxed text-slate-900 sm:text-xl dark:text-white">
                  {currentQuestion.prompt}
                </h2>
              </div>

              <div className="mt-5 grid grid-cols-1 gap-3 sm:grid-cols-2">
                {(['A', 'B', 'C', 'D'] as const).map((letter) => {
                  const style = OPTION_STYLES[letter];
                  const isCorrect = letter === currentQuestion.answer;
                  const isDimmed = picked !== null && !isCorrect && picked !== letter;
                  return (
                    <button
                      key={letter}
                      type="button"
                      disabled={picked !== null}
                      onClick={() => handleSelectAnswer(letter)}
                      className={`flex items-center gap-3 rounded-xl px-5 py-4 text-left text-sm font-extrabold text-white transition ${style.bg} ${
                        isDimmed ? 'opacity-35' : ''
                      } ${picked !== null && isCorrect ? 'ring-4 ring-emerald-300 dark:ring-emerald-500' : ''}`}
                    >
                      <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-black/20 text-base">
                        {style.shape}
                      </span>
                      <span>{currentQuestion.options?.[letter]}</span>
                    </button>
                  );
                })}
              </div>
            </>
          )}
        </div>
      </div>

      {/* Live Standings */}
      <aside className="lg:col-span-4">
        <div className="rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-[#161B22]">
          <h3 className="text-sm font-extrabold text-slate-900 dark:text-white">
            Bảng điểm trực tiếp
          </h3>
          <div className="mt-4 divide-y divide-slate-100 dark:divide-slate-800">
            {leaderboard.map((entry, idx) => (
              <div key={entry.id} className="flex items-center justify-between py-2.5 text-sm">
                <div className="flex items-center gap-2.5">
                  <span className="font-mono-num w-5 text-xs font-extrabold text-slate-400">
                    #{idx + 1}
                  </span>
                  <span
                    className={`font-bold ${
                      entry.isMe ? 'text-blue-600 dark:text-blue-400' : 'text-slate-800 dark:text-slate-200'
                    }`}
                  >
                    {entry.name}
                  </span>
                </div>
                <span className="font-mono-num font-extrabold text-slate-900 dark:text-white">
                  {entry.score}
                </span>
              </div>
            ))}
          </div>
        </div>
      </aside>
    </div>
  );
}
