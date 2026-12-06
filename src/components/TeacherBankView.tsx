import { useMemo, useState } from 'react';
import { Plus, Search, Trash2 } from 'lucide-react';
import type { AppState, CognitiveLevel, QuestionBankItem, QuestionType } from '../types';
import {
  foldVietnamese,
  formatCorrectAnswer,
  LEVEL_LABELS,
  SKILL_SHORT_LABELS,
  SKILL_TOPICS,
} from '../lib/engine';

interface TeacherBankViewProps {
  state: AppState;
  onAddQuestion: (q: QuestionBankItem) => void;
  onDeleteQuestion: (id: string) => void;
}

export function TeacherBankView({
  state,
  onAddQuestion,
  onDeleteQuestion,
}: TeacherBankViewProps) {
  const [query, setQuery] = useState('');
  const [topicFilter, setTopicFilter] = useState('all');
  const [levelFilter, setLevelFilter] = useState<string>('all');
  const [typeFilter, setTypeFilter] = useState<string>('all');
  const [composerOpen, setComposerOpen] = useState(false);

  // Composer form state
  const [topic, setTopic] = useState<string>(SKILL_TOPICS[0]);
  const [level, setLevel] = useState<CognitiveLevel>('th');
  const [qType, setQType] = useState<QuestionType>('mcq');
  const [prompt, setPrompt] = useState('');
  const [optA, setOptA] = useState('');
  const [optB, setOptB] = useState('');
  const [optC, setOptC] = useState('');
  const [optD, setOptD] = useState('');
  const [mcqAnswer, setMcqAnswer] = useState<'A' | 'B' | 'C' | 'D'>('A');
  const [stmtA, setStmtA] = useState('');
  const [stmtB, setStmtB] = useState('');
  const [stmtC, setStmtC] = useState('');
  const [stmtD, setStmtD] = useState('');
  const [tfAnswer, setTfAnswer] = useState<Record<'a' | 'b' | 'c' | 'd', boolean>>({
    a: true,
    b: false,
    c: true,
    d: false,
  });
  const [explanation, setExplanation] = useState('');

  const filtered = useMemo(() => {
    const q = foldVietnamese(query);
    return state.questionBank.filter((item) => {
      if (topicFilter !== 'all' && item.topic !== topicFilter) return false;
      if (levelFilter !== 'all' && item.level !== levelFilter) return false;
      if (typeFilter !== 'all' && item.type !== typeFilter) return false;
      if (!q) return true;
      return (
        foldVietnamese(item.prompt).includes(q) ||
        foldVietnamese(item.topic).includes(q) ||
        foldVietnamese(item.explanation || '').includes(q)
      );
    });
  }, [state.questionBank, query, topicFilter, levelFilter, typeFilter]);

  const levelCounts = useMemo(() => {
    const counts: Record<CognitiveLevel, number> = { nb: 0, th: 0, vd: 0, vdc: 0 };
    for (const q of state.questionBank) {
      counts[q.level] += 1;
    }
    return counts;
  }, [state.questionBank]);

  const handleAdd = (e: React.FormEvent) => {
    e.preventDefault();
    if (!prompt.trim()) return;
    if (qType === 'mcq' && (!optA.trim() || !optB.trim())) return;
    if (qType === 'tf4' && (!stmtA.trim() || !stmtB.trim())) return;

    const item: QuestionBankItem =
      qType === 'mcq'
        ? {
            id: `q-custom-${Date.now()}`,
            subject: 'Tiếng Anh',
            topic,
            level,
            type: 'mcq',
            prompt: prompt.trim(),
            options: {
              A: optA.trim(),
              B: optB.trim(),
              C: optC.trim() || 'Option C',
              D: optD.trim() || 'Option D',
            },
            answer: mcqAnswer,
            explanation: explanation.trim() || undefined,
            code: 'GV-MOI',
            createdAt: Date.now(),
          }
        : {
            id: `q-custom-${Date.now()}`,
            subject: 'Tiếng Anh',
            topic,
            level,
            type: 'tf4',
            prompt: prompt.trim(),
            statements: {
              a: stmtA.trim(),
              b: stmtB.trim(),
              c: stmtC.trim() || 'Ý c',
              d: stmtD.trim() || 'Ý d',
            },
            answer: { ...tfAnswer },
            explanation: explanation.trim() || undefined,
            code: 'GV-MOI',
            createdAt: Date.now(),
          };

    onAddQuestion(item);
    setPrompt('');
    setOptA('');
    setOptB('');
    setOptC('');
    setOptD('');
    setStmtA('');
    setStmtB('');
    setStmtC('');
    setStmtD('');
    setExplanation('');
    setComposerOpen(false);
  };

  const totalBank = Math.max(1, state.questionBank.length);

  return (
    <div className="space-y-6">
      {/* Header + Cognitive Distribution Bar */}
      <div className="rounded-2xl border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-[#161B22]">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <p className="text-xs font-semibold uppercase tracking-wider text-blue-600 dark:text-blue-400">
              Kho câu hỏi chuẩn hóa · Trắc nghiệm & Đúng/Sai 4 ý
            </p>
            <h1 className="mt-1 text-2xl font-extrabold text-slate-900 dark:text-white">
              Ngân Hàng Câu Hỏi ({state.questionBank.length} câu)
            </h1>
          </div>

          <button
            type="button"
            onClick={() => setComposerOpen((o) => !o)}
            className="inline-flex items-center gap-1.5 rounded-xl bg-blue-600 px-4 py-2.5 text-xs font-bold text-white hover:bg-blue-700"
          >
            <Plus className="h-4 w-4" />
            {composerOpen ? 'Đóng khung soạn câu' : 'Thêm câu hỏi mới'}
          </button>
        </div>

        {/* Cognitive Level Distribution Bar */}
        <div className="mt-5">
          <div className="flex h-2.5 overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
            <div className="bg-emerald-500" style={{ width: `${(levelCounts.nb / totalBank) * 100}%` }} />
            <div className="bg-blue-500" style={{ width: `${(levelCounts.th / totalBank) * 100}%` }} />
            <div className="bg-amber-500" style={{ width: `${(levelCounts.vd / totalBank) * 100}%` }} />
            <div className="bg-rose-500" style={{ width: `${(levelCounts.vdc / totalBank) * 100}%` }} />
          </div>
          <div className="mt-2 flex flex-wrap gap-4 text-xs font-semibold text-slate-600 dark:text-slate-400">
            <span>Nhận biết: <strong className="font-mono-num text-emerald-700 dark:text-emerald-400">{levelCounts.nb}</strong></span>
            <span>Thông hiểu: <strong className="font-mono-num text-blue-700 dark:text-blue-400">{levelCounts.th}</strong></span>
            <span>Vận dụng: <strong className="font-mono-num text-amber-700 dark:text-amber-400">{levelCounts.vd}</strong></span>
            <span>Vận dụng cao: <strong className="font-mono-num text-rose-700 dark:text-rose-400">{levelCounts.vdc}</strong></span>
          </div>
        </div>

        {/* Filters */}
        <div className="mt-5 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <div className="relative">
            <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Tìm nội dung câu hỏi..."
              className="w-full rounded-xl border border-slate-200 bg-slate-50 py-2 pr-3 pl-9 text-sm text-slate-900 focus:border-blue-500 focus:bg-white focus:outline-hidden dark:border-slate-700 dark:bg-slate-900 dark:text-white"
            />
          </div>
          <select
            aria-label="Lọc chuyên đề"
            value={topicFilter}
            onChange={(e) => setTopicFilter(e.target.value)}
            className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-sm font-medium text-slate-800 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
          >
            <option value="all">Tất cả chuyên đề</option>
            {SKILL_TOPICS.map((t) => (
              <option key={t} value={t}>
                {SKILL_SHORT_LABELS[t]} ({t})
              </option>
            ))}
          </select>
          <select
            aria-label="Lọc mức độ"
            value={levelFilter}
            onChange={(e) => setLevelFilter(e.target.value)}
            className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-sm font-medium text-slate-800 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
          >
            <option value="all">Tất cả mức độ</option>
            <option value="nb">Nhận biết</option>
            <option value="th">Thông hiểu</option>
            <option value="vd">Vận dụng</option>
            <option value="vdc">Vận dụng cao</option>
          </select>
          <select
            aria-label="Lọc dạng câu hỏi"
            value={typeFilter}
            onChange={(e) => setTypeFilter(e.target.value)}
            className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-sm font-medium text-slate-800 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
          >
            <option value="all">Tất cả dạng câu</option>
            <option value="mcq">Trắc nghiệm ABCD</option>
            <option value="tf4">Đúng/Sai 4 ý (GD&ĐT)</option>
          </select>
        </div>
      </div>

      {/* Inline Add Question Composer */}
      {composerOpen && (
        <form
          onSubmit={handleAdd}
          className="rounded-2xl border border-blue-200 bg-white p-6 dark:border-blue-900/60 dark:bg-[#161B22]"
        >
          <h2 className="text-base font-extrabold text-slate-900 dark:text-white">
            Soạn câu hỏi mới vào ngân hàng
          </h2>
          <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-3">
            <select
              value={topic}
              onChange={(e) => setTopic(e.target.value)}
              className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-sm font-medium text-slate-800 dark:border-slate-700 dark:bg-slate-900 dark:text-white"
            >
              {SKILL_TOPICS.map((t) => (
                <option key={t} value={t}>
                  {SKILL_SHORT_LABELS[t]}
                </option>
              ))}
            </select>
            <select
              value={level}
              onChange={(e) => setLevel(e.target.value as CognitiveLevel)}
              className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-sm font-medium text-slate-800 dark:border-slate-700 dark:bg-slate-900 dark:text-white"
            >
              <option value="nb">Nhận biết</option>
              <option value="th">Thông hiểu</option>
              <option value="vd">Vận dụng</option>
              <option value="vdc">Vận dụng cao</option>
            </select>
            <select
              value={qType}
              onChange={(e) => setQType(e.target.value as QuestionType)}
              className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-sm font-medium text-slate-800 dark:border-slate-700 dark:bg-slate-900 dark:text-white"
            >
              <option value="mcq">Trắc nghiệm ABCD</option>
              <option value="tf4">Đúng/Sai 4 ý (GD&ĐT)</option>
            </select>
          </div>

          <textarea
            rows={2}
            required
            value={prompt}
            onChange={(e) => setPrompt(e.target.value)}
            placeholder="Nhập đề bài tiếng Anh..."
            className="mt-3 w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-sm text-slate-900 focus:border-blue-500 focus:bg-white focus:outline-hidden dark:border-slate-700 dark:bg-slate-900 dark:text-white"
          />

          {qType === 'mcq' ? (
            <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2">
              <input
                type="text"
                required
                value={optA}
                onChange={(e) => setOptA(e.target.value)}
                placeholder="Đáp án A"
                className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-900 dark:text-white"
              />
              <input
                type="text"
                required
                value={optB}
                onChange={(e) => setOptB(e.target.value)}
                placeholder="Đáp án B"
                className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-900 dark:text-white"
              />
              <input
                type="text"
                value={optC}
                onChange={(e) => setOptC(e.target.value)}
                placeholder="Đáp án C"
                className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-900 dark:text-white"
              />
              <input
                type="text"
                value={optD}
                onChange={(e) => setOptD(e.target.value)}
                placeholder="Đáp án D"
                className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-900 dark:text-white"
              />
              <div className="flex items-center gap-2 sm:col-span-2">
                <span className="text-xs font-bold text-slate-600 dark:text-slate-300">Đáp án đúng:</span>
                {(['A', 'B', 'C', 'D'] as const).map((l) => (
                  <button
                    key={l}
                    type="button"
                    onClick={() => setMcqAnswer(l)}
                    className={`rounded-lg px-3 py-1 text-xs font-extrabold ${
                      mcqAnswer === l
                        ? 'bg-emerald-600 text-white'
                        : 'border border-slate-200 text-slate-600 dark:border-slate-700 dark:text-slate-300'
                    }`}
                  >
                    {l}
                  </button>
                ))}
              </div>
            </div>
          ) : (
            <div className="mt-3 space-y-2.5">
              {(['a', 'b', 'c', 'd'] as const).map((sub) => {
                const val = sub === 'a' ? stmtA : sub === 'b' ? stmtB : sub === 'c' ? stmtC : stmtD;
                const setter = sub === 'a' ? setStmtA : sub === 'b' ? setStmtB : sub === 'c' ? setStmtC : setStmtD;
                return (
                  <div key={sub} className="flex items-center gap-2">
                    <span className="font-mono-num w-5 text-xs font-extrabold text-blue-600">{sub})</span>
                    <input
                      type="text"
                      value={val}
                      onChange={(e) => setter(e.target.value)}
                      placeholder={`Nội dung nhận định ${sub}...`}
                      className="flex-1 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-900 dark:text-white"
                    />
                    <button
                      type="button"
                      onClick={() => setTfAnswer((p) => ({ ...p, [sub]: !p[sub] }))}
                      className={`rounded-lg px-3 py-2 text-xs font-bold ${
                        tfAnswer[sub] ? 'bg-emerald-600 text-white' : 'bg-rose-600 text-white'
                      }`}
                    >
                      {tfAnswer[sub] ? 'Đúng' : 'Sai'}
                    </button>
                  </div>
                );
              })}
            </div>
          )}

          <input
            type="text"
            value={explanation}
            onChange={(e) => setExplanation(e.target.value)}
            placeholder="Giải thích ngắn bằng tiếng Việt (tùy chọn)..."
            className="mt-3 w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2 text-sm dark:border-slate-700 dark:bg-slate-900 dark:text-white"
          />

          <div className="mt-4 flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setComposerOpen(false)}
              className="rounded-xl border border-slate-200 px-4 py-2 text-xs font-bold text-slate-600 dark:border-slate-700 dark:text-slate-300"
            >
              Hủy
            </button>
            <button
              type="submit"
              className="rounded-xl bg-blue-600 px-5 py-2 text-xs font-bold text-white hover:bg-blue-700"
            >
              Lưu vào ngân hàng
            </button>
          </div>
        </form>
      )}

      {/* Question Cards List */}
      <div className="space-y-3">
        {filtered.map((q) => (
          <article
            key={q.id}
            className="rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-[#161B22]"
          >
            <div className="flex items-start justify-between gap-3">
              <div className="space-y-1.5">
                <p className="text-xs font-semibold text-slate-500 dark:text-slate-400">
                  {SKILL_SHORT_LABELS[q.topic] || q.topic} · {LEVEL_LABELS[q.level]} ·{' '}
                  {q.type === 'tf4' ? 'Đúng/Sai 4 ý' : 'Trắc nghiệm ABCD'}
                  {q.code ? ` · Mã ${q.code}` : ''}
                </p>
                <h3 className="text-sm font-bold leading-relaxed text-slate-900 dark:text-white">
                  {q.prompt}
                </h3>
                <p className="text-xs font-bold text-emerald-700 dark:text-emerald-400">
                  Đáp án: {formatCorrectAnswer(q)}
                </p>
                {q.explanation && (
                  <p className="text-xs text-slate-600 dark:text-slate-400">{q.explanation}</p>
                )}
              </div>
              <button
                type="button"
                aria-label={`Xóa câu hỏi ${q.id}`}
                onClick={() => onDeleteQuestion(q.id)}
                className="shrink-0 rounded-lg p-2 text-slate-400 hover:bg-rose-50 hover:text-rose-600 dark:hover:bg-rose-950/60"
              >
                <Trash2 className="h-4 w-4" />
              </button>
            </div>
          </article>
        ))}
      </div>
    </div>
  );
}
