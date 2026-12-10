import { useEffect, useMemo, useState } from 'react';
import {
  CheckCircle2,
  Clock,
  Lock,
  Play,
  RotateCcw,
  Sparkles,
  Star,
  Volume2,
  X,
  Zap,
} from 'lucide-react';
import type { AppState, MiniGameKind, VocabSet, VocabWord } from '../types';
import { sfx, speakEnglish } from '../lib/audio';

interface LearningPathViewProps {
  state: AppState;
  onCompleteNode: (payload: {
    nodeKey: string;
    stars: number;
    accuracy: number;
    xp: number;
    coins: number;
    wordResults: { wordId: string; correct: boolean }[];
  }) => void;
}

interface NodeDescriptor {
  set: VocabSet;
  nodeIndex: number;
  nodeKey: string;
  label: string;
  gameKind: MiniGameKind;
  words: VocabWord[];
}

const GAME_META: Record<MiniGameKind, { title: string; subtitle: string }> = {
  quiz: { title: 'Trắc nghiệm phản xạ', subtitle: 'Chọn nghĩa hoặc từ tiếng Anh chính xác' },
  flip: { title: 'Lật thẻ trí nhớ', subtitle: 'Ghép cặp từ tiếng Anh với nghĩa tiếng Việt' },
  scramble: { title: 'Ghép chữ đúng chính tả', subtitle: 'Sắp xếp chữ cái thành từ tiếng Anh chuẩn' },
  speed: { title: 'Thử thách 30 giây', subtitle: 'Đáp nhanh liên hoàn để nhân điểm combo' },
};

const NODE_KINDS: MiniGameKind[] = ['quiz', 'flip', 'scramble', 'speed'];

export function LearningPathView({ state, onCompleteNode }: LearningPathViewProps) {
  const [activeNode, setActiveNode] = useState<NodeDescriptor | null>(null);

  // Build winding path structure grouped by partName
  const groupedParts = useMemo(() => {
    const map = new Map<string, VocabSet[]>();
    const sorted = [...state.vocabSets].sort((a, b) => a.sortOrder - b.sortOrder);
    for (const set of sorted) {
      const part = set.partName || 'Lộ trình chính';
      const arr = map.get(part) || [];
      arr.push(set);
      map.set(part, arr);
    }
    return Array.from(map.entries());
  }, [state.vocabSets]);

  // Flatten ordered nodes to compute unlocked state cleanly
  const orderedNodes = useMemo(() => {
    const list: NodeDescriptor[] = [];
    const sorted = [...state.vocabSets].sort((a, b) => a.sortOrder - b.sortOrder);
    for (const set of sorted) {
      for (let i = 0; i < 4; i++) {
        const gameKind = NODE_KINDS[i % NODE_KINDS.length];
        list.push({
          set,
          nodeIndex: i,
          nodeKey: `${set.id}:${i}`,
          label: `Bài ${i + 1}`,
          gameKind,
          words: set.words,
        });
      }
    }
    return list;
  }, [state.vocabSets]);

  const unlockedSet = useMemo(() => {
    const unlocked = new Set<string>();
    // Always unlock first node and any completed node + the immediate next node
    for (let i = 0; i < orderedNodes.length; i++) {
      const node = orderedNodes[i];
      if (i === 0) {
        unlocked.add(node.nodeKey);
      } else {
        const prevKey = orderedNodes[i - 1].nodeKey;
        if (state.pathProgress[prevKey] || state.pathProgress[node.nodeKey]) {
          unlocked.add(node.nodeKey);
        }
      }
    }
    return unlocked;
  }, [orderedNodes, state.pathProgress]);

  const currentNodeKey = useMemo(() => {
    const firstPending = orderedNodes.find(
      (n) => unlockedSet.has(n.nodeKey) && !state.pathProgress[n.nodeKey],
    );
    return firstPending?.nodeKey || orderedNodes[0]?.nodeKey;
  }, [orderedNodes, unlockedSet, state.pathProgress]);

  const totalStars = Object.values(state.pathProgress).reduce((s, r) => s + r.stars, 0);
  const maxStars = orderedNodes.length * 3;

  return (
    <div className="space-y-6">
      {/* Header Summary */}
      <div className="flex flex-wrap items-end justify-between gap-4 rounded-2xl border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-[#161B22]">
        <div>
          <p className="text-xs font-semibold uppercase tracking-wider text-blue-600 dark:text-blue-400">
            Lộ trình từ vựng & phản xạ
          </p>
          <h1 className="mt-1 text-2xl font-extrabold text-slate-900 dark:text-white">
            Bản đồ Chinh phục Tiếng Anh
          </h1>
          <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
            Mỗi cửa gồm 4 chặng mini-game luân phiên: Trắc nghiệm · Lật thẻ · Ghép chữ · Tốc độ 30 giây.
          </p>
        </div>
        <div className="flex items-center gap-6 text-right">
          <div>
            <p className="text-xs text-slate-500 dark:text-slate-400">Sao tích lũy</p>
            <p className="font-mono-num text-xl font-extrabold text-amber-600 dark:text-amber-400">
              {totalStars}/{maxStars} ★
            </p>
          </div>
          <div>
            <p className="text-xs text-slate-500 dark:text-slate-400">Chặng hoàn thành</p>
            <p className="font-mono-num text-xl font-extrabold text-slate-900 dark:text-white">
              {Object.keys(state.pathProgress).length}/{orderedNodes.length}
            </p>
          </div>
        </div>
      </div>

      {/* Parts & Winding Path Doors */}
      {groupedParts.map(([partName, sets]) => (
        <section key={partName} className="space-y-4">
          <div className="flex items-center gap-3">
            <h2 className="text-sm font-extrabold uppercase tracking-wider text-slate-500 dark:text-slate-400">
              {partName}
            </h2>
            <div className="h-px flex-1 bg-slate-200 dark:bg-slate-800" />
          </div>

          <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
            {sets.map((set) => {
              const setNodes = orderedNodes.filter((n) => n.set.id === set.id);
              const setStars = setNodes.reduce(
                (sum, n) => sum + (state.pathProgress[n.nodeKey]?.stars || 0),
                0,
              );

              return (
                <div
                  key={set.id}
                  className="rounded-2xl border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-[#161B22]"
                >
                  <div className="flex items-start justify-between gap-3 border-b border-slate-100 pb-4 dark:border-slate-800">
                    <div>
                      <p className="text-xs font-semibold text-blue-600 dark:text-blue-400">
                        Cửa {set.sortOrder} · {set.words.length} từ vựng
                      </p>
                      <h3 className="mt-0.5 text-lg font-extrabold text-slate-900 dark:text-white">
                        {set.title}
                      </h3>
                      <p className="text-xs text-slate-500 dark:text-slate-400">{set.topic}</p>
                    </div>
                    <span className="font-mono-num text-sm font-bold text-amber-600 dark:text-amber-400">
                      {setStars}/12 ★
                    </span>
                  </div>

                  {/* Winding S-curve node list */}
                  <div className="relative mt-6 space-y-5">
                    {setNodes.map((node, idx) => {
                      const rec = state.pathProgress[node.nodeKey];
                      const isUnlocked = unlockedSet.has(node.nodeKey);
                      const isCurrent = node.nodeKey === currentNodeKey;
                      const offsets = ['ml-0', 'ml-10 sm:ml-16', 'ml-16 sm:ml-24', 'ml-6 sm:ml-12'];

                      const hasWords = node.words.length > 0;
                      return (
                        <div key={node.nodeKey} className={`flex items-center gap-4 ${offsets[idx % offsets.length]}`}>
                          <button
                            type="button"
                            disabled={!isUnlocked || !hasWords}
                            onClick={() => {
                              if (!hasWords) return;
                              sfx.pop();
                              setActiveNode(node);
                            }}
                            aria-label={`${set.title} - ${node.label} (${GAME_META[node.gameKind].title})`}
                            className={`relative flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl border-2 text-sm font-extrabold transition ${
                              rec
                                ? 'border-emerald-500 bg-emerald-500 text-white hover:bg-emerald-600'
                                : isCurrent
                                  ? 'border-blue-600 bg-blue-600 text-white shadow-md shadow-blue-600/25 hover:bg-blue-700'
                                  : isUnlocked
                                    ? 'border-blue-300 bg-blue-50 text-blue-700 hover:bg-blue-100 dark:border-blue-700 dark:bg-blue-950/60 dark:text-blue-300'
                                    : 'cursor-not-allowed border-slate-200 bg-slate-100 text-slate-400 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-500'
                            }`}
                          >
                            {!isUnlocked ? (
                              <Lock className="h-5 w-5" />
                            ) : rec ? (
                              <CheckCircle2 className="h-6 w-6" />
                            ) : (
                              <Play className="h-5 w-5 fill-current" />
                            )}
                          </button>

                          <div className="min-w-0 flex-1">
                            <div className="flex items-center gap-2">
                              <span className="text-sm font-bold text-slate-900 dark:text-white">
                                {node.label}: {GAME_META[node.gameKind].title}
                              </span>
                            </div>
                            <p className="text-xs text-slate-500 dark:text-slate-400">
                              {GAME_META[node.gameKind].subtitle}
                            </p>
                            <div className="mt-1 flex items-center gap-1">
                              {[1, 2, 3].map((s) => (
                                <Star
                                  key={s}
                                  className={`h-3.5 w-3.5 ${
                                    rec && rec.stars >= s
                                      ? 'fill-amber-400 text-amber-400'
                                      : 'text-slate-300 dark:text-slate-700'
                                  }`}
                                />
                              ))}
                              {rec && (
                                <span className="font-mono-num ml-1.5 text-[11px] font-semibold text-emerald-700 dark:text-emerald-400">
                                  Tốt nhất {rec.bestAcc}%
                                </span>
                              )}
                              {!rec && isCurrent && (
                                <span className="ml-1.5 text-[11px] font-bold text-blue-600 dark:text-blue-400">
                                  · Đang mở
                                </span>
                              )}
                            </div>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      ))}

      {/* Interactive Lesson & Mini-Game Modal */}
      {activeNode && (
        <MiniGameModal
          node={activeNode}
          onClose={() => setActiveNode(null)}
          onFinish={(result) => {
            onCompleteNode({
              nodeKey: activeNode.nodeKey,
              stars: result.stars,
              accuracy: result.accuracy,
              xp: result.xp,
              coins: result.coins,
              wordResults: result.wordResults,
            });
          }}
        />
      )}
    </div>
  );
}

interface MiniGameModalProps {
  node: NodeDescriptor;
  onClose: () => void;
  onFinish: (result: {
    stars: number;
    accuracy: number;
    xp: number;
    coins: number;
    wordResults: { wordId: string; correct: boolean }[];
  }) => void;
}

function MiniGameModal({ node, onClose, onFinish }: MiniGameModalProps) {
  const [finished, setFinished] = useState<{
    stars: number;
    accuracy: number;
    xp: number;
    coins: number;
  } | null>(null);

  const handleComplete = (accuracy: number, wordResults: { wordId: string; correct: boolean }[]) => {
    const clampedAcc = Math.max(0, Math.min(100, Math.round(accuracy)));
    const stars = clampedAcc >= 90 ? 3 : clampedAcc >= 65 ? 2 : 1;
    const xp = 15 + stars * 10;
    const coins = 8 + stars * 5;
    sfx.complete();
    setFinished({ stars, accuracy: clampedAcc, xp, coins });
    onFinish({ stars, accuracy: clampedAcc, xp, coins, wordResults });
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/65 p-4 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-label={`${node.set.title} - ${GAME_META[node.gameKind].title}`}
    >
      <div className="w-full max-w-2xl rounded-2xl border border-slate-200 bg-white p-6 shadow-2xl dark:border-slate-700 dark:bg-[#161B22]">
        <div className="flex items-center justify-between border-b border-slate-100 pb-4 dark:border-slate-800">
          <div>
            <p className="text-xs font-semibold uppercase tracking-wider text-blue-600 dark:text-blue-400">
              {node.set.title} · {node.label}
            </p>
            <h3 className="text-lg font-extrabold text-slate-900 dark:text-white">
              {GAME_META[node.gameKind].title}
            </h3>
          </div>
          <button
            type="button"
            aria-label="Đóng mini-game"
            onClick={onClose}
            className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {finished ? (
          <div className="py-8 text-center">
            <div className="flex justify-center gap-2">
              {[1, 2, 3].map((s) => (
                <Star
                  key={s}
                  className={`h-10 w-10 ${
                    finished.stars >= s ? 'fill-amber-400 text-amber-400' : 'text-slate-300 dark:text-slate-700'
                  }`}
                />
              ))}
            </div>
            <h4 className="mt-4 text-2xl font-extrabold text-slate-900 dark:text-white">
              Hoàn thành chặng học!
            </h4>
            <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
              Độ chính xác <strong className="font-mono-num text-slate-900 dark:text-white">{finished.accuracy}%</strong> · Nhận{' '}
              <strong className="font-mono-num text-blue-600 dark:text-blue-400">+{finished.xp} XP</strong> ·{' '}
              <strong className="font-mono-num text-amber-600 dark:text-amber-400">+{finished.coins} xu</strong>
            </p>
            <p className="mt-2 text-xs text-slate-500 dark:text-slate-400">
              XP đã được cộng cho Linh thú đồng hành và Lò ấp trứng của bạn.
            </p>
            <button
              type="button"
              onClick={onClose}
              className="mt-6 rounded-xl bg-blue-600 px-6 py-2.5 text-sm font-bold text-white hover:bg-blue-700"
            >
              Tiếp tục bản đồ
            </button>
          </div>
        ) : (
          <div className="mt-5">
            {node.gameKind === 'quiz' && <QuizMiniGame words={node.words} onDone={handleComplete} />}
            {node.gameKind === 'flip' && <FlipMiniGame words={node.words} onDone={handleComplete} />}
            {node.gameKind === 'scramble' && <ScrambleMiniGame words={node.words} onDone={handleComplete} />}
            {node.gameKind === 'speed' && <SpeedMiniGame words={node.words} onDone={handleComplete} />}
          </div>
        )}
      </div>
    </div>
  );
}

/* 1. Quiz Mini-Game */
function QuizMiniGame({
  words,
  onDone,
}: {
  words: VocabWord[];
  onDone: (acc: number, results: { wordId: string; correct: boolean }[]) => void;
}) {
  const deck = useMemo(() => words.slice(0, 5), [words]);
  const [idx, setIdx] = useState(0);
  const [picked, setPicked] = useState<string | null>(null);
  const [results, setResults] = useState<{ wordId: string; correct: boolean }[]>([]);

  const current = deck[idx];
  const options = useMemo(() => {
    if (!current) return [];
    const distractors = words.filter((w) => w.id !== current.id).slice(0, 3);
    const all = [current, ...distractors];
    // Deterministic rotate based on index so choices aren't always first
    const shift = idx % all.length;
    return [...all.slice(shift), ...all.slice(0, shift)];
  }, [current, words, idx]);

  if (!current) return null;

  const choose = (word: VocabWord) => {
    if (picked) return;
    const ok = word.id === current.id;
    setPicked(word.id);
    if (ok) sfx.correct();
    else sfx.wrong();
    const nextResults = [...results, { wordId: current.id, correct: ok }];
    setResults(nextResults);

    window.setTimeout(() => {
      if (idx + 1 >= deck.length) {
        const correctCount = nextResults.filter((r) => r.correct).length;
        onDone((correctCount / deck.length) * 100, nextResults);
      } else {
        setPicked(null);
        setIdx((i) => i + 1);
      }
    }, 650);
  };

  return (
    <div className="space-y-5">
      <div className="flex items-center justify-between text-xs font-semibold text-slate-500 dark:text-slate-400">
        <span>Câu {idx + 1}/{deck.length}</span>
        <button
          type="button"
          onClick={() => speakEnglish(current.word)}
          className="inline-flex items-center gap-1.5 text-blue-600 hover:underline dark:text-blue-400"
        >
          <Volume2 className="h-4 w-4" />
          Nghe phát âm
        </button>
      </div>

      <div className="rounded-xl bg-slate-50 p-6 text-center dark:bg-slate-900/70">
        <p className="text-3xl font-extrabold tracking-tight text-slate-900 dark:text-white">{current.word}</p>
        <p className="mt-1 font-mono-num text-sm text-slate-500 dark:text-slate-400">{current.ipa}</p>
        <p className="mt-2 text-xs italic text-slate-500 dark:text-slate-400">“{current.example}”</p>
      </div>

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        {options.map((opt) => {
          const isSelected = picked === opt.id;
          const isAnswer = opt.id === current.id;
          let cls =
            'border-slate-200 bg-white text-slate-800 hover:border-blue-400 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100';
          if (picked) {
            if (isAnswer) cls = 'border-emerald-500 bg-emerald-50 text-emerald-900 dark:bg-emerald-950/60 dark:text-emerald-200';
            else if (isSelected) cls = 'border-rose-500 bg-rose-50 text-rose-900 dark:bg-rose-950/60 dark:text-rose-200';
          }
          return (
            <button
              key={opt.id}
              type="button"
              onClick={() => choose(opt)}
              className={`rounded-xl border-2 px-4 py-3.5 text-left text-sm font-bold transition ${cls}`}
            >
              {opt.meaning}
            </button>
          );
        })}
      </div>
    </div>
  );
}

/* 2. 3D Flip Memory Matching Mini-Game */
function FlipMiniGame({
  words,
  onDone,
}: {
  words: VocabWord[];
  onDone: (acc: number, results: { wordId: string; correct: boolean }[]) => void;
}) {
  const subset = useMemo(() => words.slice(0, 4), [words]);
  const cards = useMemo(() => {
    const raw = subset.flatMap((w) => [
      { uid: `${w.id}-en`, wordId: w.id, side: 'en' as const, text: w.word },
      { uid: `${w.id}-vi`, wordId: w.id, side: 'vi' as const, text: w.meaning },
    ]);
    // Interleave deterministically
    return [raw[0], raw[3], raw[6], raw[1], raw[4], raw[7], raw[2], raw[5]].filter(Boolean);
  }, [subset]);

  const [flipped, setFlipped] = useState<string[]>([]);
  const [matched, setMatched] = useState<Set<string>>(new Set());
  const [attempts, setAttempts] = useState(0);

  const handleFlip = (uid: string, wordId: string) => {
    if (matched.has(wordId) || flipped.includes(uid) || flipped.length >= 2) return;
    sfx.pop();
    const next = [...flipped, uid];
    setFlipped(next);

    if (next.length === 2) {
      setAttempts((a) => a + 1);
      const first = cards.find((c) => c.uid === next[0]);
      const second = cards.find((c) => c.uid === next[1]);
      if (first && second && first.wordId === second.wordId && first.side !== second.side) {
        sfx.correct();
        const nextMatched = new Set(matched);
        nextMatched.add(first.wordId);
        setMatched(nextMatched);
        setFlipped([]);
        if (nextMatched.size === subset.length) {
          const acc = Math.min(100, Math.round((subset.length / Math.max(subset.length, attempts + 1)) * 100));
          window.setTimeout(() => {
            onDone(
              acc,
              subset.map((w) => ({ wordId: w.id, correct: true })),
            );
          }, 400);
        }
      } else {
        sfx.wrong();
        window.setTimeout(() => setFlipped([]), 650);
      }
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between text-xs font-semibold text-slate-500 dark:text-slate-400">
        <span>Đã ghép {matched.size}/{subset.length} cặp</span>
        <span className="font-mono-num">Lượt thử: {attempts}</span>
      </div>
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        {cards.map((card) => {
          const isOpen = flipped.includes(card.uid) || matched.has(card.wordId);
          const isDone = matched.has(card.wordId);
          return (
            <button
              key={card.uid}
              type="button"
              onClick={() => handleFlip(card.uid, card.wordId)}
              className={`flex min-h-[88px] items-center justify-center rounded-xl border-2 p-3 text-center text-sm font-bold transition ${
                isDone
                  ? 'border-emerald-500 bg-emerald-50 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-200'
                  : isOpen
                    ? 'border-blue-500 bg-blue-50 text-blue-900 dark:bg-blue-950/60 dark:text-blue-200'
                    : 'border-slate-200 bg-slate-100 text-slate-400 hover:border-blue-300 dark:border-slate-700 dark:bg-slate-800'
              }`}
            >
              {isOpen ? card.text : '?'}
            </button>
          );
        })}
      </div>
    </div>
  );
}

/* 3. Letter Scramble Mini-Game */
function ScrambleMiniGame({
  words,
  onDone,
}: {
  words: VocabWord[];
  onDone: (acc: number, results: { wordId: string; correct: boolean }[]) => void;
}) {
  const deck = useMemo(() => words.slice(0, 4), [words]);
  const [idx, setIdx] = useState(0);
  const [typed, setTyped] = useState('');
  const [feedback, setFeedback] = useState<'idle' | 'ok' | 'err'>('idle');
  const [results, setResults] = useState<{ wordId: string; correct: boolean }[]>([]);

  const current = deck[idx];
  const scrambledLetters = useMemo(() => {
    if (!current) return [];
    const chars = current.word.toLowerCase().split('');
    return chars.map((ch, i) => ({ ch, key: `${idx}-${i}` })).reverse();
  }, [current, idx]);

  if (!current) return null;

  const submitWord = () => {
    const ok = typed.trim().toLowerCase() === current.word.toLowerCase();
    setFeedback(ok ? 'ok' : 'err');
    if (ok) sfx.correct();
    else sfx.wrong();

    const nextResults = [...results, { wordId: current.id, correct: ok }];
    setResults(nextResults);

    window.setTimeout(() => {
      if (idx + 1 >= deck.length) {
        const correctCount = nextResults.filter((r) => r.correct).length;
        onDone((correctCount / deck.length) * 100, nextResults);
      } else {
        setTyped('');
        setFeedback('idle');
        setIdx((i) => i + 1);
      }
    }, 700);
  };

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between text-xs font-semibold text-slate-500 dark:text-slate-400">
        <span>Từ {idx + 1}/{deck.length}</span>
        <button
          type="button"
          onClick={() => speakEnglish(current.word)}
          className="inline-flex items-center gap-1 text-blue-600 hover:underline dark:text-blue-400"
        >
          <Volume2 className="h-4 w-4" />
          Nghe gợi ý
        </button>
      </div>

      <div className="rounded-xl bg-slate-50 p-5 text-center dark:bg-slate-900/70">
        <p className="text-xs font-semibold uppercase text-slate-500 dark:text-slate-400">Nghĩa tiếng Việt</p>
        <p className="mt-1 text-xl font-extrabold text-slate-900 dark:text-white">{current.meaning}</p>
        <p className="mt-1 font-mono-num text-xs text-slate-500 dark:text-slate-400">{current.ipa}</p>
      </div>

      {/* Letter tiles */}
      <div className="flex flex-wrap justify-center gap-2">
        {scrambledLetters.map((tile) => (
          <button
            key={tile.key}
            type="button"
            onClick={() => {
              sfx.pop();
              setTyped((prev) => prev + tile.ch);
            }}
            className="flex h-10 w-10 items-center justify-center rounded-xl border border-slate-300 bg-white font-mono-num text-base font-extrabold uppercase text-slate-800 hover:border-blue-500 hover:bg-blue-50 dark:border-slate-700 dark:bg-slate-800 dark:text-white"
          >
            {tile.ch}
          </button>
        ))}
      </div>

      <div className="flex gap-2">
        <input
          type="text"
          value={typed}
          onChange={(e) => setTyped(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && typed.trim()) submitWord();
          }}
          placeholder="Gõ hoặc bấm các chữ cái ở trên..."
          className="flex-1 rounded-xl border border-slate-300 bg-white px-4 py-2.5 font-mono-num text-sm font-bold text-slate-900 focus:border-blue-500 focus:outline-hidden dark:border-slate-700 dark:bg-slate-900 dark:text-white"
        />
        <button
          type="button"
          aria-label="Xóa chữ đang nhập"
          onClick={() => setTyped('')}
          className="rounded-xl border border-slate-200 px-3 text-slate-600 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
        >
          <RotateCcw className="h-4 w-4" />
        </button>
        <button
          type="button"
          onClick={submitWord}
          disabled={!typed.trim()}
          className="rounded-xl bg-blue-600 px-5 py-2.5 text-sm font-bold text-white hover:bg-blue-700 disabled:opacity-40"
        >
          Kiểm tra
        </button>
      </div>

      {feedback === 'ok' && (
        <p className="text-center text-sm font-bold text-emerald-600 dark:text-emerald-400">
          Chính xác! {current.word}
        </p>
      )}
      {feedback === 'err' && (
        <p className="text-center text-sm font-bold text-rose-600 dark:text-rose-400">
          Đáp án đúng: {current.word}
        </p>
      )}
    </div>
  );
}

/* 4. 30-Second Speed Blitz Mini-Game */
function SpeedMiniGame({
  words,
  onDone,
}: {
  words: VocabWord[];
  onDone: (acc: number, results: { wordId: string; correct: boolean }[]) => void;
}) {
  const [timeLeft, setTimeLeft] = useState(30);
  const [round, setRound] = useState(0);
  const [combo, setCombo] = useState(0);
  const [results, setResults] = useState<{ wordId: string; correct: boolean }[]>([]);

  useEffect(() => {
    if (timeLeft <= 0) {
      const total = Math.max(1, results.length);
      const correct = results.filter((r) => r.correct).length;
      onDone(results.length === 0 ? 50 : (correct / total) * 100, results);
      return;
    }
    const id = window.setInterval(() => setTimeLeft((t) => t - 1), 1000);
    return () => window.clearInterval(id);
  }, [timeLeft, results, onDone]);

  const current = words[round % words.length];
  const options = useMemo(() => {
    const others = words.filter((w) => w.id !== current.id).slice(0, 3);
    const arr = [current, ...others];
    const shift = round % arr.length;
    return [...arr.slice(shift), ...arr.slice(0, shift)];
  }, [current, words, round]);

  const pick = (opt: VocabWord) => {
    const ok = opt.id === current.id;
    if (ok) {
      sfx.correct();
      setCombo((c) => c + 1);
    } else {
      sfx.wrong();
      setCombo(0);
    }
    const nextResults = [...results, { wordId: current.id, correct: ok }];
    setResults(nextResults);

    if (nextResults.length >= 8) {
      const correct = nextResults.filter((r) => r.correct).length;
      onDone((correct / nextResults.length) * 100, nextResults);
    } else {
      setRound((r) => r + 1);
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between text-xs font-bold">
        <span className="font-mono-num inline-flex items-center gap-1.5 text-rose-600 dark:text-rose-400">
          <Clock className="h-4 w-4" />
          Còn {timeLeft}s
        </span>
        <span className="font-mono-num inline-flex items-center gap-1 text-amber-600 dark:text-amber-400">
          <Zap className="h-4 w-4" />
          Combo x{combo} · Câu {results.length + 1}/8
        </span>
      </div>

      <div className="rounded-xl bg-slate-50 p-6 text-center dark:bg-slate-900/70">
        <Sparkles className="mx-auto h-5 w-5 text-blue-600 dark:text-blue-400" />
        <p className="mt-2 text-2xl font-extrabold text-slate-900 dark:text-white">{current.meaning}</p>
        <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">Chọn nhanh từ tiếng Anh tương ứng</p>
      </div>

      <div className="grid grid-cols-2 gap-3">
        {options.map((opt) => (
          <button
            key={opt.id}
            type="button"
            onClick={() => pick(opt)}
            className="rounded-xl border border-slate-200 bg-white px-4 py-3.5 text-sm font-extrabold text-slate-900 transition hover:border-blue-500 hover:bg-blue-50 dark:border-slate-700 dark:bg-slate-900 dark:text-white dark:hover:bg-blue-950/50"
          >
            {opt.word}
          </button>
        ))}
      </div>
    </div>
  );
}
