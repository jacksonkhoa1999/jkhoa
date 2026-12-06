import { useState } from 'react';
import { BookOpen, CheckCircle2, Eye, EyeOff, Volume2 } from 'lucide-react';
import type { AppState, Story } from '../types';
import { SEED_STORIES } from '../data/seed';
import { sfx, speakEnglish } from '../lib/audio';

interface StoriesViewProps {
  state: AppState;
  onCompleteStoryQuiz: (storyId: string, correct: number, total: number) => void;
}

export function StoriesView({ state, onCompleteStoryQuiz }: StoriesViewProps) {
  const [activeId, setActiveId] = useState<string>(SEED_STORIES[0].id);
  const [showVi, setShowVi] = useState(true);
  const [slowMode, setSlowMode] = useState(false);
  const [selectedWord, setSelectedWord] = useState<{
    token: string;
    ipa: string;
    meaning: string;
  } | null>(null);
  const [quizAnswers, setQuizAnswers] = useState<Record<number, number>>({});
  const [quizSubmitted, setQuizSubmitted] = useState(false);

  const story: Story = SEED_STORIES.find((s) => s.id === activeId) || SEED_STORIES[0];

  const handleSelectStory = (id: string) => {
    setActiveId(id);
    setSelectedWord(null);
    setQuizAnswers({});
    setQuizSubmitted(false);
  };

  const handleReadAll = () => {
    const fullText = story.lines.map((l) => l.en).join(' ');
    speakEnglish(fullText, slowMode);
  };

  const handleWordClick = (rawToken: string) => {
    const cleaned = rawToken.toLowerCase().replace(/[^a-z']/g, '');
    if (!cleaned) return;
    speakEnglish(cleaned, slowMode);
    const entry = story.glossary[cleaned];
    if (entry) {
      setSelectedWord({ token: cleaned, ipa: entry.ipa, meaning: entry.meaning });
    } else {
      setSelectedWord({
        token: cleaned,
        ipa: 'Nhấn vào từ in đậm có gạch chân để xem giải thích chi tiết',
        meaning: 'Đã phát âm mẫu từ này',
      });
    }
  };

  const handleSubmitQuiz = () => {
    let correct = 0;
    story.quiz.forEach((q, idx) => {
      if (quizAnswers[idx] === q.answerIndex) correct += 1;
    });
    setQuizSubmitted(true);
    if (correct === story.quiz.length) sfx.complete();
    else sfx.pop();
    onCompleteStoryQuiz(story.id, correct, story.quiz.length);
  };

  return (
    <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
      {/* Story Picker Sidebar */}
      <aside className="space-y-3 lg:col-span-4">
        <div className="rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-[#161B22]">
          <p className="text-xs font-semibold uppercase tracking-wider text-blue-600 dark:text-blue-400">
            Kho truyện ngắn & hội thoại
          </p>
          <h1 className="mt-1 text-xl font-extrabold text-slate-900 dark:text-white">
            Đọc hiểu Tương tác
          </h1>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            Chạm vào bất kỳ từ tiếng Anh nào để nghe phát âm và tra nghĩa tức thì.
          </p>

          <div className="mt-4 space-y-2.5">
            {SEED_STORIES.map((st) => {
              const rec = state.storiesRead[st.id];
              const isSelected = st.id === story.id;
              return (
                <button
                  key={st.id}
                  type="button"
                  onClick={() => handleSelectStory(st.id)}
                  className={`w-full rounded-xl border p-4 text-left transition ${
                    isSelected
                      ? 'border-blue-600 bg-blue-50/70 dark:border-blue-500 dark:bg-blue-950/40'
                      : 'border-slate-200 bg-white hover:bg-slate-50 dark:border-slate-800 dark:bg-slate-900/40 dark:hover:bg-slate-800/60'
                  }`}
                >
                  <div className="flex items-center justify-between text-xs font-semibold text-slate-500 dark:text-slate-400">
                    <span>
                      {st.kind === 'dialogue' ? 'Hội thoại' : 'Truyện ngắn'} · Trình độ {st.level}
                    </span>
                    {rec && (
                      <span className="font-mono-num text-emerald-600 dark:text-emerald-400">
                        {rec.best}/{rec.total} ✓
                      </span>
                    )}
                  </div>
                  <h2 className="mt-1 text-sm font-extrabold text-slate-900 dark:text-white">
                    {st.title}
                  </h2>
                  <p className="mt-1 text-xs text-slate-600 dark:text-slate-400 line-clamp-2">
                    {st.summary}
                  </p>
                </button>
              );
            })}
          </div>
        </div>
      </aside>

      {/* Interactive Story Reader */}
      <section className="space-y-5 lg:col-span-8">
        <div className="rounded-2xl border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-[#161B22]">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-4 dark:border-slate-800">
            <div>
              <p className="text-xs font-semibold text-blue-600 dark:text-blue-400">
                {story.kind === 'dialogue' ? 'Hội thoại thực tế' : 'Bài đọc song ngữ'} · Trình độ {story.level}
              </p>
              <h2 className="mt-0.5 text-xl font-extrabold text-slate-900 dark:text-white">
                {story.title}
              </h2>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={handleReadAll}
                className="inline-flex items-center gap-1.5 rounded-xl bg-blue-600 px-3.5 py-2 text-xs font-bold text-white hover:bg-blue-700"
              >
                <Volume2 className="h-4 w-4" />
                Nghe cả bài
              </button>
              <button
                type="button"
                onClick={() => setSlowMode((s) => !s)}
                className={`rounded-xl border px-3 py-2 text-xs font-bold transition ${
                  slowMode
                    ? 'border-blue-600 bg-blue-50 text-blue-700 dark:border-blue-500 dark:bg-blue-950/60 dark:text-blue-300'
                    : 'border-slate-200 text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300'
                }`}
              >
                {slowMode ? 'Tốc độ 0.65x' : 'Tốc độ 1.0x'}
              </button>
              <button
                type="button"
                onClick={() => setShowVi((v) => !v)}
                className="inline-flex items-center gap-1 rounded-xl border border-slate-200 px-3 py-2 text-xs font-bold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
              >
                {showVi ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
                {showVi ? 'Ẩn bản dịch' : 'Hiện bản dịch'}
              </button>
            </div>
          </div>

          {/* Selected Word Glossary Bar */}
          {selectedWord && (
            <div className="mt-4 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-blue-200 bg-blue-50/70 px-4 py-3 text-sm dark:border-blue-900 dark:bg-blue-950/40">
              <div>
                <span className="font-extrabold text-slate-900 dark:text-white">{selectedWord.token}</span>{' '}
                <span className="font-mono-num text-xs text-blue-700 dark:text-blue-300">{selectedWord.ipa}</span>
                <p className="text-xs font-medium text-slate-700 dark:text-slate-300">{selectedWord.meaning}</p>
              </div>
              <button
                type="button"
                onClick={() => speakEnglish(selectedWord.token, slowMode)}
                className="inline-flex items-center gap-1 rounded-lg bg-white px-3 py-1.5 text-xs font-bold text-blue-700 shadow-xs dark:bg-slate-800 dark:text-blue-300"
              >
                <Volume2 className="h-3.5 w-3.5" />
                Đọc lại
              </button>
            </div>
          )}

          {/* Lines */}
          <div className="mt-5 space-y-4">
            {story.lines.map((line, i) => {
              const tokens = line.en.split(/\s+/);
              return (
                <div
                  key={i}
                  className="rounded-xl border border-slate-100 bg-slate-50/60 p-4 dark:border-slate-800 dark:bg-slate-900/50"
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="space-y-1.5">
                      {line.speaker && (
                        <p className="text-xs font-extrabold uppercase tracking-wider text-blue-600 dark:text-blue-400">
                          {line.speaker}
                        </p>
                      )}
                      <p className="text-base leading-relaxed font-medium text-slate-900 dark:text-slate-100">
                        {tokens.map((tok, tIdx) => {
                          const key = tok.toLowerCase().replace(/[^a-z']/g, '');
                          const inGlossary = Boolean(story.glossary[key]);
                          return (
                            <span key={tIdx}>
                              <button
                                type="button"
                                onClick={() => handleWordClick(tok)}
                                className={`rounded px-0.5 transition hover:bg-blue-100 dark:hover:bg-blue-900/60 ${
                                  inGlossary
                                    ? 'font-bold text-blue-700 underline decoration-blue-400/70 decoration-dotted underline-offset-4 dark:text-blue-300'
                                    : ''
                                }`}
                              >
                                {tok}
                              </button>{' '}
                            </span>
                          );
                        })}
                      </p>
                      {showVi && (
                        <p className="text-xs leading-relaxed text-slate-600 dark:text-slate-400">
                          {line.vi}
                        </p>
                      )}
                    </div>
                    <button
                      type="button"
                      aria-label={`Nghe câu ${i + 1}`}
                      onClick={() => speakEnglish(line.en, slowMode)}
                      className="shrink-0 rounded-lg p-2 text-slate-500 hover:bg-white hover:text-blue-600 dark:hover:bg-slate-800 dark:hover:text-blue-400"
                    >
                      <Volume2 className="h-4 w-4" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        {/* Comprehension Quiz */}
        <div className="rounded-2xl border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-[#161B22]">
          <div className="flex items-center gap-2">
            <BookOpen className="h-4 w-4 text-blue-600 dark:text-blue-400" />
            <h3 className="text-base font-extrabold text-slate-900 dark:text-white">
              Câu hỏi đọc hiểu nhanh
            </h3>
          </div>

          <div className="mt-4 space-y-5">
            {story.quiz.map((q, qIdx) => (
              <div key={qIdx} className="space-y-2.5">
                <p className="text-sm font-bold text-slate-900 dark:text-slate-100">
                  {qIdx + 1}. {q.prompt}
                </p>
                <div className="space-y-2">
                  {q.options.map((opt, optIdx) => {
                    const picked = quizAnswers[qIdx] === optIdx;
                    const isCorrect = optIdx === q.answerIndex;
                    let cls =
                      'border-slate-200 text-slate-800 hover:border-blue-400 dark:border-slate-700 dark:text-slate-200';
                    if (quizSubmitted) {
                      if (isCorrect)
                        cls =
                          'border-emerald-500 bg-emerald-50 text-emerald-900 dark:bg-emerald-950/60 dark:text-emerald-200';
                      else if (picked)
                        cls = 'border-rose-500 bg-rose-50 text-rose-900 dark:bg-rose-950/60 dark:text-rose-200';
                    } else if (picked) {
                      cls = 'border-blue-600 bg-blue-50 text-blue-900 dark:bg-blue-950/60 dark:text-blue-200';
                    }
                    return (
                      <button
                        key={optIdx}
                        type="button"
                        disabled={quizSubmitted}
                        onClick={() => setQuizAnswers((prev) => ({ ...prev, [qIdx]: optIdx }))}
                        className={`block w-full rounded-xl border px-4 py-2.5 text-left text-sm font-medium transition ${cls}`}
                      >
                        {opt}
                      </button>
                    );
                  })}
                </div>
              </div>
            ))}
          </div>

          <div className="mt-5 flex items-center justify-between border-t border-slate-100 pt-4 dark:border-slate-800">
            {quizSubmitted ? (
              <p className="inline-flex items-center gap-1.5 text-sm font-bold text-emerald-600 dark:text-emerald-400">
                <CheckCircle2 className="h-4 w-4" />
                Đã chấm bài đọc hiểu · +20 XP
              </p>
            ) : (
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Hoàn thành câu hỏi để nhận +20 XP cho linh thú
              </p>
            )}
            <button
              type="button"
              onClick={handleSubmitQuiz}
              disabled={quizSubmitted || Object.keys(quizAnswers).length < story.quiz.length}
              className="rounded-xl bg-blue-600 px-5 py-2 text-xs font-bold text-white hover:bg-blue-700 disabled:opacity-40"
            >
              Chấm điểm đọc hiểu
            </button>
          </div>
        </div>
      </section>
    </div>
  );
}
