import { useMemo, useState } from 'react';
import { ArrowRight, CheckCircle2, FolderPlus, Plus, Search, Tag, Trash2 } from 'lucide-react';
import type { AppState, CognitiveLevel, QuestionBankItem, QuestionType } from '../types';
import {
  foldVietnamese,
  formatCorrectAnswer,
  getAvailableTopics,
  getTopicDisplayLabel,
  LEVEL_LABELS,
} from '../lib/engine';
import { sfx } from '../lib/audio';

interface TeacherBankViewProps {
  state: AppState;
  onAddQuestion: (q: QuestionBankItem) => void;
  onDeleteQuestion: (id: string) => void;
  onAddTopic: (topic: string) => void;
  onAssignTopicToQuestions: (questionIds: string[], topic: string) => void;
  onCreateMatrixForTopic: (topic: string) => void;
}

export function TeacherBankView({
  state,
  onAddQuestion,
  onDeleteQuestion,
  onAddTopic,
  onAssignTopicToQuestions,
  onCreateMatrixForTopic,
}: TeacherBankViewProps) {
  const availableTopics = useMemo(
    () => getAvailableTopics(state.questionBank, state.questionTopics),
    [state.questionBank, state.questionTopics],
  );

  const [query, setQuery] = useState('');
  const [topicFilter, setTopicFilter] = useState('all');
  const [levelFilter, setLevelFilter] = useState<string>('all');
  const [typeFilter, setTypeFilter] = useState<string>('all');
  const [composerOpen, setComposerOpen] = useState(false);

  // Create custom topic state
  const [newTopicInput, setNewTopicInput] = useState('');
  const [topicNotice, setTopicNotice] = useState('');

  // Multi-select questions for batch topic assignment
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [batchTargetTopic, setBatchTargetTopic] = useState<string>(availableTopics[0] || '');

  // Composer form state
  const [topic, setTopic] = useState<string>(availableTopics[0] || 'Grammar & Tenses');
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

  const topicCounts = useMemo(() => {
    const map = new Map<string, number>();
    for (const q of state.questionBank) {
      map.set(q.topic, (map.get(q.topic) || 0) + 1);
    }
    return map;
  }, [state.questionBank]);

  const filtered = useMemo(() => {
    const q = foldVietnamese(query);
    return state.questionBank.filter((item) => {
      if (topicFilter !== 'all' && foldVietnamese(item.topic) !== foldVietnamese(topicFilter)) {
        return false;
      }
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

  const visibleSelectedIds = useMemo(
    () => filtered.filter((q) => selectedIds.has(q.id)).map((q) => q.id),
    [filtered, selectedIds],
  );

  const levelCounts = useMemo(() => {
    const counts: Record<CognitiveLevel, number> = { nb: 0, th: 0, vd: 0, vdc: 0 };
    for (const q of filtered) {
      counts[q.level] += 1;
    }
    return counts;
  }, [filtered]);

  const handleCreateTopic = (e: React.FormEvent) => {
    e.preventDefault();
    const clean = newTopicInput.trim();
    if (!clean) return;
    onAddTopic(clean);
    setTopicFilter(clean);
    setTopic(clean);
    setBatchTargetTopic(clean);
    setNewTopicInput('');
    sfx.correct();
    setTopicNotice(`Đã thêm chủ đề "${clean}". Bạn có thể soạn câu mới hoặc gán câu có sẵn vào chủ đề này.`);
    window.setTimeout(() => setTopicNotice(''), 3500);
  };

  const handleToggleSelect = (id: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const handleToggleSelectAllVisible = () => {
    const allSelected = filtered.length > 0 && visibleSelectedIds.length === filtered.length;
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (allSelected) {
        filtered.forEach((q) => next.delete(q.id));
      } else {
        filtered.forEach((q) => next.add(q.id));
      }
      return next;
    });
  };

  const handleBatchAssignTopic = () => {
    const target = batchTargetTopic || availableTopics[0];
    if (!target || visibleSelectedIds.length === 0) return;
    onAssignTopicToQuestions(visibleSelectedIds, target);
    setSelectedIds(new Set());
    sfx.complete();
    setTopicNotice(
      `Đã chuyển ${visibleSelectedIds.length} câu hỏi sang chủ đề "${getTopicDisplayLabel(target)}".`,
    );
    window.setTimeout(() => setTopicNotice(''), 3500);
  };

  const handleAdd = (e: React.FormEvent) => {
    e.preventDefault();
    if (!prompt.trim()) return;
    if (qType === 'mcq' && (!optA.trim() || !optB.trim())) return;
    if (qType === 'tf4' && (!stmtA.trim() || !stmtB.trim())) return;

    const chosenTopic = topic.trim() || availableTopics[0] || 'Grammar & Tenses';
    const item: QuestionBankItem =
      qType === 'mcq'
        ? {
            id: `q-custom-${Date.now()}`,
            subject: 'Tiếng Anh',
            topic: chosenTopic,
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
            topic: chosenTopic,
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
    sfx.complete();
  };

  const totalVisible = Math.max(1, filtered.length);

  return (
    <div className="space-y-6">
      {/* Header + Topic Manager + Cognitive Distribution */}
      <div className="rounded-2xl border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-[#161B22]">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <p className="text-xs font-semibold uppercase tracking-wider text-blue-600 dark:text-blue-400">
              Kho câu hỏi phân theo Chủ đề · Đồng bộ chính xác với Ma trận sinh đề
            </p>
            <h1 className="mt-1 text-2xl font-extrabold text-slate-900 dark:text-white">
              Ngân Hàng Câu Hỏi ({state.questionBank.length} câu · {availableTopics.length} chủ đề)
            </h1>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {topicFilter !== 'all' && (
              <button
                type="button"
                onClick={() => onCreateMatrixForTopic(topicFilter)}
                className="inline-flex items-center gap-1.5 rounded-xl border border-emerald-300 bg-emerald-50 px-3.5 py-2.5 text-xs font-bold text-emerald-800 hover:bg-emerald-100 dark:border-emerald-800 dark:bg-emerald-950/50 dark:text-emerald-300"
              >
                Tạo đề ma trận từ chủ đề này
                <ArrowRight className="h-3.5 w-3.5" />
              </button>
            )}
            <button
              type="button"
              onClick={() => {
                if (!composerOpen && topicFilter !== 'all') {
                  setTopic(topicFilter);
                }
                setComposerOpen((o) => !o);
              }}
              className="inline-flex items-center gap-1.5 rounded-xl bg-blue-600 px-4 py-2.5 text-xs font-bold text-white hover:bg-blue-700"
            >
              <Plus className="h-4 w-4" />
              {composerOpen ? 'Đóng khung soạn câu' : 'Thêm câu hỏi mới'}
            </button>
          </div>
        </div>

        {/* Topic Selector & Create Custom Topic Bar */}
        <div className="mt-5 rounded-xl border border-slate-200/80 bg-slate-50/70 p-4 dark:border-slate-800 dark:bg-slate-900/50">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <Tag className="h-4 w-4 text-blue-600 dark:text-blue-400" />
              <p className="text-xs font-extrabold uppercase tracking-wider text-slate-700 dark:text-slate-200">
                Chọn & Quản lý chủ đề bộ câu hỏi
              </p>
            </div>
            <form onSubmit={handleCreateTopic} className="flex w-full max-w-sm items-center gap-2">
              <input
                type="text"
                value={newTopicInput}
                onChange={(e) => setNewTopicInput(e.target.value)}
                placeholder="Tên chủ đề mới (vd: Unit 1: Family Life)"
                className="flex-1 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs text-slate-900 focus:border-blue-500 focus:outline-hidden dark:border-slate-700 dark:bg-slate-900 dark:text-white"
              />
              <button
                type="submit"
                className="inline-flex shrink-0 items-center gap-1 rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-bold text-white hover:bg-slate-800 dark:bg-blue-600 dark:hover:bg-blue-700"
              >
                <FolderPlus className="h-3.5 w-3.5" />
                Thêm chủ đề
              </button>
            </form>
          </div>

          <div className="mt-3 flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => setTopicFilter('all')}
              className={`rounded-xl border px-3 py-1.5 text-xs font-bold transition ${
                topicFilter === 'all'
                  ? 'border-blue-600 bg-blue-600 text-white'
                  : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300'
              }`}
            >
              Tất cả ({state.questionBank.length})
            </button>
            {availableTopics.map((t) => {
              const count = topicCounts.get(t) || 0;
              const active = topicFilter === t;
              return (
                <button
                  key={t}
                  type="button"
                  onClick={() => {
                    setTopicFilter(t);
                    setTopic(t);
                  }}
                  className={`rounded-xl border px-3 py-1.5 text-xs font-bold transition ${
                    active
                      ? 'border-blue-600 bg-blue-600 text-white'
                      : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300'
                  }`}
                >
                  {getTopicDisplayLabel(t)}{' '}
                  <span className="font-mono-num opacity-80">({count})</span>
                </button>
              );
            })}
          </div>

          {topicNotice && (
            <p className="mt-2.5 inline-flex items-center gap-1.5 text-xs font-bold text-emerald-700 dark:text-emerald-400">
              <CheckCircle2 className="h-3.5 w-3.5" />
              {topicNotice}
            </p>
          )}
        </div>

        {/* Cognitive Level Distribution Bar */}
        <div className="mt-5">
          <div className="flex h-2.5 overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
            <div className="bg-emerald-500" style={{ width: `${(levelCounts.nb / totalVisible) * 100}%` }} />
            <div className="bg-blue-500" style={{ width: `${(levelCounts.th / totalVisible) * 100}%` }} />
            <div className="bg-amber-500" style={{ width: `${(levelCounts.vd / totalVisible) * 100}%` }} />
            <div className="bg-rose-500" style={{ width: `${(levelCounts.vdc / totalVisible) * 100}%` }} />
          </div>
          <div className="mt-2 flex flex-wrap gap-4 text-xs font-semibold text-slate-600 dark:text-slate-400">
            <span>Nhận biết: <strong className="font-mono-num text-emerald-700 dark:text-emerald-400">{levelCounts.nb}</strong></span>
            <span>Thông hiểu: <strong className="font-mono-num text-blue-700 dark:text-blue-400">{levelCounts.th}</strong></span>
            <span>Vận dụng: <strong className="font-mono-num text-amber-700 dark:text-amber-400">{levelCounts.vd}</strong></span>
            <span>Vận dụng cao: <strong className="font-mono-num text-rose-700 dark:text-rose-400">{levelCounts.vdc}</strong></span>
          </div>
        </div>

        {/* Search & Secondary Filters */}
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
            <option value="all">Tất cả chủ đề ({state.questionBank.length})</option>
            {availableTopics.map((t) => (
              <option key={t} value={t}>
                {getTopicDisplayLabel(t)} ({topicCounts.get(t) || 0})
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

        {/* Batch Assign Topic Bar */}
        {filtered.length > 0 && (
          <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 pt-4 dark:border-slate-800">
            <label className="inline-flex cursor-pointer items-center gap-2 text-xs font-bold text-slate-700 dark:text-slate-300">
              <input
                type="checkbox"
                checked={filtered.length > 0 && visibleSelectedIds.length === filtered.length}
                onChange={handleToggleSelectAllVisible}
                className="h-4 w-4 rounded border-slate-300 accent-blue-600"
              />
              Chọn tất cả ({visibleSelectedIds.length}/{filtered.length} câu đang hiện)
            </label>

            <div className="flex flex-wrap items-center gap-2">
              <select
                aria-label="Chọn chủ đề để gán cho các câu đã tích"
                value={batchTargetTopic}
                onChange={(e) => setBatchTargetTopic(e.target.value)}
                className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-semibold text-slate-800 dark:border-slate-700 dark:bg-slate-900 dark:text-white"
              >
                {availableTopics.map((t) => (
                  <option key={t} value={t}>
                    Chủ đề: {getTopicDisplayLabel(t)}
                  </option>
                ))}
              </select>
              <button
                type="button"
                disabled={visibleSelectedIds.length === 0}
                onClick={handleBatchAssignTopic}
                className="rounded-xl bg-blue-600 px-3.5 py-1.5 text-xs font-bold text-white transition hover:bg-blue-700 disabled:cursor-not-allowed disabled:bg-slate-100 disabled:text-slate-400 dark:disabled:bg-slate-800 dark:disabled:text-slate-500"
              >
                Gán chủ đề cho {visibleSelectedIds.length} câu đã chọn
              </button>
            </div>
          </div>
        )}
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
            <div>
              <label htmlFor="composer-topic" className="block text-xs font-bold text-slate-600 dark:text-slate-300">
                Chủ đề câu hỏi
              </label>
              <select
                id="composer-topic"
                value={topic}
                onChange={(e) => setTopic(e.target.value)}
                className="mt-1 w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-sm font-medium text-slate-800 dark:border-slate-700 dark:bg-slate-900 dark:text-white"
              >
                {availableTopics.map((t) => (
                  <option key={t} value={t}>
                    {getTopicDisplayLabel(t)}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label htmlFor="composer-level" className="block text-xs font-bold text-slate-600 dark:text-slate-300">
                Mức độ nhận thức
              </label>
              <select
                id="composer-level"
                value={level}
                onChange={(e) => setLevel(e.target.value as CognitiveLevel)}
                className="mt-1 w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-sm font-medium text-slate-800 dark:border-slate-700 dark:bg-slate-900 dark:text-white"
              >
                <option value="nb">Nhận biết</option>
                <option value="th">Thông hiểu</option>
                <option value="vd">Vận dụng</option>
                <option value="vdc">Vận dụng cao</option>
              </select>
            </div>
            <div>
              <label htmlFor="composer-type" className="block text-xs font-bold text-slate-600 dark:text-slate-300">
                Dạng câu hỏi
              </label>
              <select
                id="composer-type"
                value={qType}
                onChange={(e) => setQType(e.target.value as QuestionType)}
                className="mt-1 w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-sm font-medium text-slate-800 dark:border-slate-700 dark:bg-slate-900 dark:text-white"
              >
                <option value="mcq">Trắc nghiệm ABCD</option>
                <option value="tf4">Đúng/Sai 4 ý (GD&ĐT)</option>
              </select>
            </div>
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
      {filtered.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-slate-300 bg-white py-12 text-center text-sm text-slate-500 dark:border-slate-700 dark:bg-[#161B22] dark:text-slate-400">
          Chưa có câu hỏi nào trong chủ đề này. Bấm <strong>Thêm câu hỏi mới</strong> hoặc chọn câu ở chủ đề khác rồi bấm <strong>Gán chủ đề</strong>.
        </div>
      ) : (
        <div className="space-y-3">
          {filtered.map((q) => {
            const checked = selectedIds.has(q.id);
            return (
              <article
                key={q.id}
                className={`rounded-2xl border bg-white p-5 transition dark:bg-[#161B22] ${
                  checked
                    ? 'border-blue-500 bg-blue-50/30 dark:border-blue-500 dark:bg-blue-950/20'
                    : 'border-slate-200 dark:border-slate-800'
                }`}
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="flex items-start gap-3">
                    <input
                      type="checkbox"
                      aria-label={`Chọn câu hỏi ${q.id}`}
                      checked={checked}
                      onChange={() => handleToggleSelect(q.id)}
                      className="mt-1 h-4 w-4 rounded border-slate-300 accent-blue-600"
                    />
                    <div className="space-y-1.5">
                      <div className="flex flex-wrap items-center gap-2 text-xs font-semibold text-slate-500 dark:text-slate-400">
                        <select
                          aria-label={`Đổi chủ đề cho câu hỏi ${q.id}`}
                          value={q.topic}
                          onChange={(e) => onAssignTopicToQuestions([q.id], e.target.value)}
                          className="rounded-lg border border-blue-200 bg-blue-50/70 px-2 py-0.5 text-xs font-bold text-blue-700 dark:border-blue-900 dark:bg-blue-950/60 dark:text-blue-300"
                        >
                          {availableTopics.map((t) => (
                            <option key={t} value={t}>
                              {getTopicDisplayLabel(t)}
                            </option>
                          ))}
                        </select>
                        <span>· {LEVEL_LABELS[q.level]}</span>
                        <span>· {q.type === 'tf4' ? 'Đúng/Sai 4 ý' : 'Trắc nghiệm ABCD'}</span>
                        {q.code ? <span>· Mã {q.code}</span> : null}
                      </div>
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
            );
          })}
        </div>
      )}
    </div>
  );
}
