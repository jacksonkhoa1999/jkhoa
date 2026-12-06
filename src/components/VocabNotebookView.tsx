import { useMemo, useState } from 'react';
import {
  Bookmark,
  Check,
  ChevronLeft,
  ChevronRight,
  RotateCcw,
  Search,
  Volume2,
} from 'lucide-react';
import type { AppState } from '../types';
import { foldVietnamese } from '../lib/engine';
import { sfx, speakEnglish } from '../lib/audio';

interface VocabNotebookViewProps {
  state: AppState;
  onRateWord: (wordId: string, correct: boolean) => void;
  onToggleSaveWord: (wordId: string) => void;
}

const BOX_LABELS = ['Chưa học', 'Hay quên', 'Đang nhớ', 'Nhớ tốt', 'Thành thạo'];

export function VocabNotebookView({
  state,
  onRateWord,
  onToggleSaveWord,
}: VocabNotebookViewProps) {
  const [selectedSetId, setSelectedSetId] = useState<string>('all');
  const [boxFilter, setBoxFilter] = useState<string>('all');
  const [query, setQuery] = useState('');
  const [cardIndex, setCardIndex] = useState(0);
  const [flipped, setFlipped] = useState(false);

  const allWords = useMemo(
    () =>
      state.vocabSets.flatMap((set) =>
        set.words.map((w) => ({
          ...w,
          setTitle: set.title,
          box: state.vocabProgress[w.id]?.box ?? 0,
        })),
      ),
    [state.vocabSets, state.vocabProgress],
  );

  const filteredWords = useMemo(() => {
    const q = foldVietnamese(query);
    return allWords.filter((w) => {
      if (selectedSetId !== 'all' && w.setId !== selectedSetId) return false;
      if (boxFilter === 'saved' && !state.savedWordIds.includes(w.id)) return false;
      if (boxFilter === 'due' && w.box >= 3) return false;
      if (boxFilter === 'mastered' && w.box < 3) return false;
      if (!q) return true;
      return (
        foldVietnamese(w.word).includes(q) ||
        foldVietnamese(w.meaning).includes(q) ||
        foldVietnamese(w.example).includes(q)
      );
    });
  }, [allWords, selectedSetId, boxFilter, query, state.savedWordIds]);

  const safeIndex = filteredWords.length > 0 ? cardIndex % filteredWords.length : 0;
  const activeWord = filteredWords[safeIndex];

  const masteredCount = allWords.filter((w) => w.box >= 3).length;

  const handleRate = (correct: boolean) => {
    if (!activeWord) return;
    if (correct) sfx.correct();
    else sfx.wrong();
    onRateWord(activeWord.id, correct);
    setFlipped(false);
    setCardIndex((i) => (i + 1) % Math.max(1, filteredWords.length));
  };

  return (
    <div className="space-y-6">
      {/* Header & Filters */}
      <div className="rounded-2xl border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-[#161B22]">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <p className="text-xs font-semibold uppercase tracking-wider text-blue-600 dark:text-blue-400">
              Hệ thống lặp lại ngắt quãng Leitner 5 hộp
            </p>
            <h1 className="mt-1 text-2xl font-extrabold text-slate-900 dark:text-white">
              Sổ Từ Vựng & Thẻ Flashcard 3D
            </h1>
          </div>
          <div className="flex items-center gap-5 text-sm">
            <div>
              <span className="text-xs text-slate-500 dark:text-slate-400">Thành thạo</span>
              <p className="font-mono-num font-extrabold text-emerald-600 dark:text-emerald-400">
                {masteredCount}/{allWords.length} từ
              </p>
            </div>
            <div>
              <span className="text-xs text-slate-500 dark:text-slate-400">Đã đánh dấu</span>
              <p className="font-mono-num font-extrabold text-slate-900 dark:text-white">
                {state.savedWordIds.length} từ
              </p>
            </div>
          </div>
        </div>

        {/* Search & Filter Controls */}
        <div className="mt-5 grid grid-cols-1 gap-3 md:grid-cols-12">
          <div className="relative md:col-span-5">
            <Search className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              type="search"
              aria-label="Tìm từ vựng tiếng Anh hoặc nghĩa tiếng Việt"
              value={query}
              onChange={(e) => {
                setQuery(e.target.value);
                setCardIndex(0);
                setFlipped(false);
              }}
              placeholder="Tìm từ tiếng Anh hoặc nghĩa tiếng Việt (không cần dấu)..."
              className="w-full rounded-xl border border-slate-200 bg-slate-50 py-2.5 pr-3.5 pl-10 text-sm text-slate-900 focus:border-blue-500 focus:bg-white focus:outline-hidden dark:border-slate-700 dark:bg-slate-900 dark:text-white"
            />
          </div>

          <div className="md:col-span-4">
            <select
              aria-label="Lọc theo bộ từ vựng"
              value={selectedSetId}
              onChange={(e) => {
                setSelectedSetId(e.target.value);
                setCardIndex(0);
                setFlipped(false);
              }}
              className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-sm font-medium text-slate-800 focus:border-blue-500 focus:outline-hidden dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
            >
              <option value="all">Tất cả bộ từ ({allWords.length} từ)</option>
              {state.vocabSets.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.title} ({s.words.length} từ)
                </option>
              ))}
            </select>
          </div>

          <div className="flex items-center gap-1 rounded-xl bg-slate-100 p-1 md:col-span-3 dark:bg-slate-900">
            {[
              { id: 'all', label: 'Tất cả' },
              { id: 'due', label: 'Cần ôn' },
              { id: 'mastered', label: 'Đã thuộc' },
              { id: 'saved', label: 'Đã lưu' },
            ].map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => {
                  setBoxFilter(tab.id);
                  setCardIndex(0);
                  setFlipped(false);
                }}
                className={`flex-1 rounded-lg py-1.5 text-xs font-bold transition ${
                  boxFilter === tab.id
                    ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-800 dark:text-white'
                    : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Interactive 3D Flashcard Deck */}
      {activeWord ? (
        <section className="rounded-2xl border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-[#161B22]">
          <div className="flex items-center justify-between text-xs font-semibold text-slate-500 dark:text-slate-400">
            <span>
              Thẻ <span className="font-mono-num text-slate-900 dark:text-white">{safeIndex + 1}/{filteredWords.length}</span> ·{' '}
              {activeWord.setTitle} · {BOX_LABELS[activeWord.box]}
            </span>
            <button
              type="button"
              onClick={() => onToggleSaveWord(activeWord.id)}
              className={`inline-flex items-center gap-1 font-bold ${
                state.savedWordIds.includes(activeWord.id)
                  ? 'text-amber-600 dark:text-amber-400'
                  : 'text-slate-500 hover:text-slate-900 dark:text-slate-400'
              }`}
            >
              <Bookmark className={`h-4 w-4 ${state.savedWordIds.includes(activeWord.id) ? 'fill-current' : ''}`} />
              {state.savedWordIds.includes(activeWord.id) ? 'Đã lưu' : 'Đánh dấu'}
            </button>
          </div>

          {/* 3D Flip Card */}
          <div className="perspective-1000 mx-auto mt-4 max-w-xl">
            <div
              role="button"
              tabIndex={0}
              onClick={() => {
                sfx.pop();
                setFlipped((f) => !f);
              }}
              onKeyDown={(e) => {
                if (e.key === ' ' || e.key === 'Enter') {
                  e.preventDefault();
                  setFlipped((f) => !f);
                }
              }}
              aria-label="Lật thẻ từ vựng"
              className={`preserve-3d relative min-h-[240px] w-full cursor-pointer rounded-2xl transition-transform duration-500 ${
                flipped ? 'rotate-y-180' : ''
              }`}
            >
              {/* Front */}
              <div className="backface-hidden absolute inset-0 flex flex-col items-center justify-center rounded-2xl border border-slate-200 bg-slate-50 p-6 text-center dark:border-slate-700 dark:bg-slate-900/70">
                <p className="text-xs font-semibold uppercase tracking-wider text-slate-400">
                  Chạm để xem nghĩa & ví dụ
                </p>
                <h2 className="mt-3 text-4xl font-extrabold tracking-tight text-slate-900 dark:text-white">
                  {activeWord.word}
                </h2>
                <p className="mt-2 font-mono-num text-sm text-blue-600 dark:text-blue-400">
                  {activeWord.ipa}
                </p>
                <div className="mt-4 flex items-center gap-2" onClick={(e) => e.stopPropagation()}>
                  <button
                    type="button"
                    onClick={() => speakEnglish(activeWord.word, false)}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-bold text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
                  >
                    <Volume2 className="h-3.5 w-3.5 text-blue-600 dark:text-blue-400" />
                    Đọc chuẩn
                  </button>
                  <button
                    type="button"
                    onClick={() => speakEnglish(activeWord.word, true)}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-bold text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
                  >
                    Đọc chậm 0.65x
                  </button>
                </div>
              </div>

              {/* Back */}
              <div className="backface-hidden rotate-y-180 absolute inset-0 flex flex-col items-center justify-center rounded-2xl border border-blue-200 bg-blue-50/70 p-6 text-center dark:border-blue-900/60 dark:bg-blue-950/40">
                <p className="text-xs font-semibold uppercase tracking-wider text-blue-600 dark:text-blue-400">
                  Nghĩa tiếng Việt
                </p>
                <h2 className="mt-2 text-2xl font-extrabold text-slate-900 dark:text-white">
                  {activeWord.meaning}
                </h2>
                <p className="mt-3 max-w-md text-sm leading-relaxed text-slate-700 dark:text-slate-300">
                  “{activeWord.example}”
                </p>
                {activeWord.tip && (
                  <p className="mt-3 text-xs font-medium text-blue-700 dark:text-blue-300">
                    Mẹo ghi nhớ: {activeWord.tip}
                  </p>
                )}
              </div>
            </div>
          </div>

          {/* Leitner Controls */}
          <div className="mx-auto mt-5 flex max-w-xl flex-wrap items-center justify-between gap-3">
            <button
              type="button"
              onClick={() => {
                setFlipped(false);
                setCardIndex((i) => (i - 1 + filteredWords.length) % filteredWords.length);
              }}
              className="inline-flex items-center gap-1 rounded-xl border border-slate-200 px-3 py-2 text-xs font-bold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
            >
              <ChevronLeft className="h-4 w-4" />
              Trước
            </button>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => handleRate(false)}
                className="inline-flex items-center gap-1.5 rounded-xl border border-rose-200 bg-rose-50 px-4 py-2 text-xs font-bold text-rose-700 hover:bg-rose-100 dark:border-rose-900 dark:bg-rose-950/60 dark:text-rose-300"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                Chưa nhớ (Ôn lại sớm)
              </button>
              <button
                type="button"
                onClick={() => handleRate(true)}
                className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-4 py-2 text-xs font-bold text-white hover:bg-emerald-700"
              >
                <Check className="h-3.5 w-3.5" />
                Đã nhớ (+5 XP)
              </button>
            </div>

            <button
              type="button"
              onClick={() => {
                setFlipped(false);
                setCardIndex((i) => (i + 1) % filteredWords.length);
              }}
              className="inline-flex items-center gap-1 rounded-xl border border-slate-200 px-3 py-2 text-xs font-bold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
            >
              Sau
              <ChevronRight className="h-4 w-4" />
            </button>
          </div>
        </section>
      ) : (
        <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-10 text-center text-sm text-slate-500 dark:border-slate-700 dark:bg-[#161B22] dark:text-slate-400">
          Không tìm thấy từ vựng phù hợp với bộ lọc hiện tại.
        </div>
      )}

      {/* Word Directory Table */}
      <section className="rounded-2xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-[#161B22]">
        <div className="border-b border-slate-100 px-6 py-4 dark:border-slate-800">
          <h2 className="text-base font-extrabold text-slate-900 dark:text-white">
            Danh sách từ vựng ({filteredWords.length})
          </h2>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead>
              <tr className="border-b border-slate-100 text-xs font-semibold uppercase tracking-wider text-slate-500 dark:border-slate-800 dark:text-slate-400">
                <th className="px-6 py-3">Từ vựng & Phiên âm</th>
                <th className="px-4 py-3">Nghĩa tiếng Việt</th>
                <th className="hidden px-4 py-3 md:table-cell">Mức ghi nhớ</th>
                <th className="px-6 py-3 text-right">Nghe</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {filteredWords.map((w, idx) => (
                <tr
                  key={w.id}
                  onClick={() => {
                    setCardIndex(idx);
                    setFlipped(false);
                  }}
                  className="cursor-pointer transition hover:bg-slate-50 dark:hover:bg-slate-800/50"
                >
                  <td className="px-6 py-3.5">
                    <p className="font-bold text-slate-900 dark:text-white">{w.word}</p>
                    <p className="font-mono-num text-xs text-slate-500 dark:text-slate-400">{w.ipa}</p>
                  </td>
                  <td className="px-4 py-3.5">
                    <p className="font-medium text-slate-800 dark:text-slate-200">{w.meaning}</p>
                    <p className="text-xs text-slate-500 dark:text-slate-400 line-clamp-1">{w.example}</p>
                  </td>
                  <td className="hidden px-4 py-3.5 md:table-cell">
                    <span
                      className={`text-xs font-bold ${
                        w.box >= 3
                          ? 'text-emerald-600 dark:text-emerald-400'
                          : w.box === 1
                            ? 'text-rose-600 dark:text-rose-400'
                            : 'text-slate-500 dark:text-slate-400'
                      }`}
                    >
                      Hộp {w.box}/4 · {BOX_LABELS[w.box]}
                    </span>
                  </td>
                  <td className="px-6 py-3.5 text-right" onClick={(e) => e.stopPropagation()}>
                    <button
                      type="button"
                      aria-label={`Nghe phát âm từ ${w.word}`}
                      onClick={() => speakEnglish(w.word)}
                      className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-slate-200 text-blue-600 hover:bg-blue-50 dark:border-slate-700 dark:text-blue-400 dark:hover:bg-blue-950/60"
                    >
                      <Volume2 className="h-4 w-4" />
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
