import { useState } from 'react';
import { CheckCircle2, Plus, Volume2 } from 'lucide-react';
import type { AppState, VocabWord } from '../types';
import { speakEnglish } from '../lib/audio';

interface TeacherVocabAdminViewProps {
  state: AppState;
  onAddVocabWord: (setId: string, word: VocabWord) => void;
}

export function TeacherVocabAdminView({
  state,
  onAddVocabWord,
}: TeacherVocabAdminViewProps) {
  const [selectedSetId, setSelectedSetId] = useState(state.vocabSets[0]?.id || '');
  const [wordText, setWordText] = useState('');
  const [ipa, setIpa] = useState('');
  const [meaning, setMeaning] = useState('');
  const [example, setExample] = useState('');
  const [notice, setNotice] = useState('');

  const activeSet = state.vocabSets.find((s) => s.id === selectedSetId) || state.vocabSets[0];

  const handleAddWord = (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeSet || !wordText.trim() || !meaning.trim()) return;
    const cleanWord = wordText.trim();
    const parts = cleanWord.split(/[- ]+/).filter(Boolean);
    const syllables =
      parts.length > 1
        ? parts.map((p, i) => ({ text: i === 0 ? p.toUpperCase() : p, stressed: i === 0 }))
        : [
            { text: cleanWord.slice(0, Math.max(2, Math.ceil(cleanWord.length / 2))).toUpperCase(), stressed: true },
            ...(cleanWord.length > 3
              ? [{ text: cleanWord.slice(Math.ceil(cleanWord.length / 2)), stressed: false }]
              : []),
          ];

    const newWord: VocabWord = {
      id: `w-gv-${Date.now()}`,
      setId: activeSet.id,
      word: cleanWord,
      ipa: ipa.trim() || `/${cleanWord.toLowerCase()}/`,
      syllables,
      meaning: meaning.trim(),
      example: example.trim() || `Students practice the word "${cleanWord}" in class.`,
      tip: 'Từ mới giáo viên bổ sung vào lộ trình lớp.',
    };

    onAddVocabWord(activeSet.id, newWord);
    setWordText('');
    setIpa('');
    setMeaning('');
    setExample('');
    setNotice(`Đã thêm từ "${cleanWord}" vào cửa "${activeSet.title}"! Học sinh sẽ thấy ngay trên Bản đồ & Phòng Lab.`);
    window.setTimeout(() => setNotice(''), 3500);
  };

  return (
    <div className="space-y-6">
      <div className="rounded-2xl border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-[#161B22]">
        <p className="text-xs font-semibold uppercase tracking-wider text-blue-600 dark:text-blue-400">
          Đồng bộ tức thì tới Bản đồ học, Sổ từ & Phòng Lab Phát Âm
        </p>
        <h1 className="mt-1 text-2xl font-extrabold text-slate-900 dark:text-white">
          Quản Trị Bộ Từ Vựng Lộ Trình
        </h1>

        <div className="mt-5 flex flex-wrap gap-2">
          {state.vocabSets.map((set) => (
            <button
              key={set.id}
              type="button"
              onClick={() => setSelectedSetId(set.id)}
              className={`rounded-xl border px-4 py-2 text-xs font-bold transition ${
                set.id === activeSet?.id
                  ? 'border-blue-600 bg-blue-50 text-blue-700 dark:border-blue-500 dark:bg-blue-950/60 dark:text-blue-300'
                  : 'border-slate-200 text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300'
              }`}
            >
              Cửa {set.sortOrder}: {set.title} ({set.words.length})
            </button>
          ))}
        </div>

        <form onSubmit={handleAddWord} className="mt-5 grid grid-cols-1 gap-3 border-t border-slate-100 pt-5 sm:grid-cols-2 lg:grid-cols-5 dark:border-slate-800">
          <input
            type="text"
            required
            value={wordText}
            onChange={(e) => setWordText(e.target.value)}
            placeholder="Từ tiếng Anh (vd: sustainable)"
            className="rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2 text-sm dark:border-slate-700 dark:bg-slate-900 dark:text-white"
          />
          <input
            type="text"
            value={ipa}
            onChange={(e) => setIpa(e.target.value)}
            placeholder="Phiên âm IPA (vd: /səˈsteɪ.nə.bəl/)"
            className="rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2 font-mono-num text-sm dark:border-slate-700 dark:bg-slate-900 dark:text-white"
          />
          <input
            type="text"
            required
            value={meaning}
            onChange={(e) => setMeaning(e.target.value)}
            placeholder="Nghĩa tiếng Việt"
            className="rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2 text-sm dark:border-slate-700 dark:bg-slate-900 dark:text-white"
          />
          <input
            type="text"
            value={example}
            onChange={(e) => setExample(e.target.value)}
            placeholder="Câu ví dụ tiếng Anh"
            className="rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2 text-sm dark:border-slate-700 dark:bg-slate-900 dark:text-white"
          />
          <button
            type="submit"
            className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-blue-600 px-4 py-2 text-xs font-bold text-white hover:bg-blue-700"
          >
            <Plus className="h-4 w-4" />
            Thêm từ vào cửa
          </button>
        </form>

        {notice && (
          <p className="mt-3 inline-flex items-center gap-1.5 text-xs font-bold text-emerald-600 dark:text-emerald-400">
            <CheckCircle2 className="h-4 w-4" />
            {notice}
          </p>
        )}
      </div>

      {/* Words Grid Table */}
      {activeSet && (
        <div className="rounded-2xl border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-[#161B22]">
          <h2 className="text-base font-extrabold text-slate-900 dark:text-white">
            Từ vựng trong “{activeSet.title}” ({activeSet.words.length} từ)
          </h2>
          <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {activeSet.words.map((w) => (
              <div
                key={w.id}
                className="flex items-start justify-between gap-3 rounded-xl border border-slate-200 p-4 dark:border-slate-800"
              >
                <div className="min-w-0">
                  <p className="text-base font-extrabold text-slate-900 dark:text-white">{w.word}</p>
                  <p className="font-mono-num text-xs text-blue-600 dark:text-blue-400">{w.ipa}</p>
                  <p className="mt-1 text-xs font-semibold text-slate-700 dark:text-slate-300">{w.meaning}</p>
                  <p className="mt-1 text-xs text-slate-500 dark:text-slate-400 line-clamp-2">{w.example}</p>
                </div>
                <button
                  type="button"
                  aria-label={`Nghe từ ${w.word}`}
                  onClick={() => speakEnglish(w.word)}
                  className="shrink-0 rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-blue-600 dark:hover:bg-slate-800"
                >
                  <Volume2 className="h-4 w-4" />
                </button>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
