import { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  CheckSquare,
  ChevronDown,
  ChevronUp,
  ClipboardList,
  Clock,
  Coins,
  FileText,
  Filter,
  GraduationCap,
  Plus,
  Send,
  Shuffle,
  Sparkles,
  Square,
  Trash2,
  Users,
} from 'lucide-react';
import type {
  AppState,
  Assignment,
  AssignmentMode,
  CognitiveLevel,
  ExamMatrixRow,
  GeneratedExamQuestion,
  GradeLevel,
  QuestionType,
} from '../types';
import {
  evaluateMatrixCapacity,
  filterQuestionBank,
  foldVietnamese,
  formatCorrectAnswer,
  generateExamFromMatrix,
  getAvailableTopics,
  getTopicDisplayLabel,
  getTopicsForGrade,
  GRADE_LEVELS,
  inferQuestionCategoryTag,
  inferQuestionGradeLevel,
  LEVEL_LABELS,
  MATRIX_ANY_SELECTED_TOPIC,
  type MatrixShortageDetail,
} from '../lib/engine';
import {
  ALL_CLASSES_ID,
  buildPublishedAssignment,
  getAssignmentRewardPotential,
  getAssignmentTargetClassLabel,
  resolvePublishClassId,
} from '../lib/assignments';
import { sfx } from '../lib/audio';
import { QuestionContentBlock } from './QuestionContentBlock';

const MODE_LABELS: Record<AssignmentMode, string> = {
  exam: 'Kiểm tra tính giờ',
  practice: 'Ôn luyện tự do',
  homework: 'Bài về nhà',
};

interface TeacherMatrixViewProps {
  state: AppState;
  presetTopic: string | null;
  onClearPreset: () => void;
  onPublishAssignment: (asg: Assignment) => void;
  onDeleteAssignment?: (assignmentId: string) => void;
}

export function TeacherMatrixView({
  state,
  presetTopic,
  onClearPreset,
  onPublishAssignment,
  onDeleteAssignment,
}: TeacherMatrixViewProps) {
  // Grade level classification filter ('all' | 'Khối 10' | 'Khối 11' | 'Khối 12')
  const [gradeFilter, setGradeFilter] = useState<string>('all');

  const availableTopics = useMemo(
    () =>
      getTopicsForGrade(
        state.questionBank,
        state.questionTopics,
        state.vocabSets,
        state.hiddenQuestionTopics,
        state.questionTopicGrades,
        gradeFilter,
      ),
    [
      state.questionBank,
      state.questionTopics,
      state.vocabSets,
      state.hiddenQuestionTopics,
      state.questionTopicGrades,
      gradeFilter,
    ],
  );

  // Multi-select checkbox topic sources from Question Bank
  const [selectedTopics, setSelectedTopics] = useState<string[]>(() =>
    getAvailableTopics(
      state.questionBank,
      state.questionTopics,
      state.vocabSets,
      state.hiddenQuestionTopics,
    ),
  );
  const [showSourcePool, setShowSourcePool] = useState<boolean>(true);

  // Keep selectedTopics clean if topics are deleted, without overriding user's manual unchecked choices
  const validSelectedTopics = useMemo(() => {
    const validMap = new Map(availableTopics.map((t) => [foldVietnamese(t), t]));
    const out: string[] = [];
    const seen = new Set<string>();
    for (const s of selectedTopics) {
      const k = foldVietnamese(s);
      const canonical = validMap.get(k);
      if (canonical && !seen.has(k)) {
        seen.add(k);
        out.push(canonical);
      }
    }
    return out;
  }, [availableTopics, selectedTopics]);

  const gradeCounts = useMemo(() => {
    const counts: Record<GradeLevel, number> = {
      'Khối 10': 0,
      'Khối 11': 0,
      'Khối 12': 0,
    };
    for (const q of state.questionBank) {
      counts[inferQuestionGradeLevel(q)] += 1;
    }
    return counts;
  }, [state.questionBank]);

  const gradeScopedBank = useMemo(
    () => filterQuestionBank(state.questionBank, { gradeLevel: gradeFilter }),
    [state.questionBank, gradeFilter],
  );

  const topicQuestionCounts = useMemo(() => {
    const map = new Map<string, number>();
    for (const q of gradeScopedBank) {
      map.set(foldVietnamese(q.topic), (map.get(foldVietnamese(q.topic)) || 0) + 1);
    }
    return map;
  }, [gradeScopedBank]);

  // Live filtered question pool matching selected Khối lớp AND checked topics ONLY
  const matchingSourceQuestions = useMemo(
    () =>
      filterQuestionBank(state.questionBank, {
        gradeLevel: gradeFilter,
        topics: validSelectedTopics,
      }),
    [state.questionBank, gradeFilter, validSelectedTopics],
  );

  const [title, setTitle] = useState('Đề kiểm tra tổng hợp từ Ma trận thông minh');
  const [classId, setClassId] = useState<string>(ALL_CLASSES_ID);
  const [mode, setMode] = useState<AssignmentMode>('exam');
  const [duration, setDuration] = useState(15);
  const [rewardXp, setRewardXp] = useState(60);
  const [rewardCoins, setRewardCoins] = useState(30);
  const [confirmDeleteAsgId, setConfirmDeleteAsgId] = useState<string | null>(null);

  const effectiveClassId = useMemo(
    () => resolvePublishClassId(state.classes, classId),
    [state.classes, classId],
  );

  const [rows, setRows] = useState<ExamMatrixRow[]>([
    { id: 'm-1', topic: 'Grammar & Tenses', level: 'nb', type: 'mcq', count: 2, pointsPerQuestion: 1 },
    { id: 'm-2', topic: 'Vocabulary & Collocations', level: 'th', type: 'mcq', count: 2, pointsPerQuestion: 1 },
    { id: 'm-3', topic: 'Sentence Transformation & Clauses', level: 'vd', type: 'mcq', count: 1, pointsPerQuestion: 2 },
    { id: 'm-4', topic: 'Reading Comprehension', level: 'vd', type: 'tf4', count: 1, pointsPerQuestion: 4 },
  ]);
  const [preview, setPreview] = useState<GeneratedExamQuestion[] | null>(null);
  const [shortages, setShortages] = useState<MatrixShortageDetail[]>([]);
  const [publishedNotice, setPublishedNotice] = useState<string>('');

  // Pre-fill matrix when teacher jumps from Question Bank topic or Class Weakness Heatmap
  useEffect(() => {
    if (!presetTopic) return;
    const displayLabel = getTopicDisplayLabel(presetTopic);
    const topicMcqCount = state.questionBank.filter(
      (q) => q.type === 'mcq' && foldVietnamese(q.topic) === foldVietnamese(presetTopic),
    ).length;
    const topicTf4Count = state.questionBank.filter(
      (q) => q.type === 'tf4' && foldVietnamese(q.topic) === foldVietnamese(presetTopic),
    ).length;

    setGradeFilter('all');
    setSelectedTopics([presetTopic]);
    setTitle(`Đề kiểm tra chuyên đề: ${displayLabel}`);
    setMode('exam');
    setDuration(15);

    const nextRows: ExamMatrixRow[] = [];
    if (topicMcqCount > 0 || topicTf4Count === 0) {
      nextRows.push({
        id: `top-mcq-${Date.now()}`,
        topic: presetTopic,
        level: 'nb',
        type: 'mcq',
        count: Math.max(1, Math.min(3, topicMcqCount || 2)),
        pointsPerQuestion: 2,
      });
    }
    if (topicMcqCount >= 4) {
      nextRows.push({
        id: `top-mcq-th-${Date.now()}`,
        topic: presetTopic,
        level: 'th',
        type: 'mcq',
        count: Math.min(2, topicMcqCount - 3),
        pointsPerQuestion: 2,
      });
    }
    if (topicTf4Count > 0) {
      nextRows.push({
        id: `top-tf4-${Date.now()}`,
        topic: presetTopic,
        level: 'vd',
        type: 'tf4',
        count: 1,
        pointsPerQuestion: 2,
      });
    }
    setRows(nextRows);
    setPreview(null);
    setShortages([]);
    onClearPreset();
  }, [presetTopic, onClearPreset, state.questionBank]);

  // Keep row topics synced inside checked topics (remap unchecked row topics to MATRIX_ANY_SELECTED_TOPIC)
  const syncRowsToSelectedTopics = (nextSelected: string[]) => {
    const allowedFolded = new Set(nextSelected.map((t) => foldVietnamese(t)));
    setRows((prev) =>
      prev.map((r) => {
        if (r.topic === MATRIX_ANY_SELECTED_TOPIC) return r;
        if (allowedFolded.has(foldVietnamese(r.topic))) return r;
        return {
          ...r,
          topic: MATRIX_ANY_SELECTED_TOPIC,
        };
      }),
    );
  };

  const handleToggleTopicCheckbox = (topicName: string) => {
    const folded = foldVietnamese(topicName);
    const exists = validSelectedTopics.some((t) => foldVietnamese(t) === folded);
    const nextSelected = exists
      ? validSelectedTopics.filter((t) => foldVietnamese(t) !== folded)
      : [...validSelectedTopics, topicName];
    setSelectedTopics(nextSelected);
    syncRowsToSelectedTopics(nextSelected);
    setPreview(null);
    setShortages([]);
    setPublishedNotice('');
  };

  const handleSelectAllTopics = () => {
    setSelectedTopics(availableTopics);
    setPreview(null);
    setShortages([]);
    setPublishedNotice('');
  };

  const handleClearAllTopics = () => {
    setSelectedTopics([]);
    setRows((prev) => prev.map((r) => ({ ...r, topic: MATRIX_ANY_SELECTED_TOPIC })));
    setPreview(null);
    setShortages([]);
    setPublishedNotice('');
  };

  const handleSelectGrade = (nextGrade: string) => {
    setGradeFilter(nextGrade);
    setPreview(null);
    setShortages([]);
    setPublishedNotice('');
  };

  const capacity = useMemo(
    () =>
      evaluateMatrixCapacity(state.questionBank, rows, 1, {
        gradeLevel: gradeFilter,
        filterTopics: validSelectedTopics,
      }),
    [state.questionBank, rows, gradeFilter, validSelectedTopics],
  );

  const handleUpdateRow = (id: string, patch: Partial<ExamMatrixRow>) => {
    setRows((prev) => prev.map((r) => (r.id === id ? { ...r, ...patch } : r)));
    setPreview(null);
    setPublishedNotice('');
  };

  const handleAddRow = () => {
    const defaultTopic =
      validSelectedTopics.length === 1
        ? validSelectedTopics[0]
        : MATRIX_ANY_SELECTED_TOPIC;
    setRows((prev) => [
      ...prev,
      {
        id: `m-${Date.now()}`,
        topic: defaultTopic,
        level: 'th',
        type: 'mcq',
        count: 1,
        pointsPerQuestion: 1,
      },
    ]);
    setPreview(null);
    setPublishedNotice('');
  };

  const handleGenerate = () => {
    sfx.pop();
    const res = generateExamFromMatrix(state.questionBank, rows, Math.random, {
      gradeLevel: gradeFilter,
      filterTopics: validSelectedTopics,
    });
    setPreview(res.questions);
    setShortages(res.shortages);
    setPublishedNotice('');
  };

  const handlePublish = () => {
    const generatedRes =
      preview !== null && preview.length > 0
        ? { questions: preview, shortages }
        : generateExamFromMatrix(state.questionBank, rows, Math.random, {
            gradeLevel: gradeFilter,
            filterTopics: validSelectedTopics,
          });
    setShortages(generatedRes.shortages);
    if (!generatedRes.questions.length) {
      setPreview([]);
      return;
    }

    const gradeNote = gradeFilter !== 'all' ? `${gradeFilter} · ` : '';
    const topicNote =
      validSelectedTopics.length > 0
        ? `Chủ đề: ${validSelectedTopics.map(getTopicDisplayLabel).join(', ')}. `
        : '';
    const targetClsLabel = getAssignmentTargetClassLabel(effectiveClassId, state.classes);
    const newAssignment = buildPublishedAssignment({
      title,
      requestedClassId: effectiveClassId,
      classes: state.classes,
      mode,
      durationMinutes: Math.max(5, duration),
      instructions: `${gradeNote}${topicNote}Đề được trộn chặt chẽ từ Ngân hàng câu hỏi theo khối lớp và các chủ đề đã tích chọn (tự động đảo đáp án A/B/C/D).`,
      questions: generatedRes.questions,
      rewardXp,
      rewardCoins,
    });
    sfx.complete();
    onPublishAssignment(newAssignment);
    setPreview(newAssignment.questions);
    setPublishedNotice(
      `Đã phát hành "${newAssignment.title}" (${newAssignment.questions.length} câu hỏi · thưởng tối đa +${newAssignment.rewardXp} XP & +${newAssignment.rewardCoins} xu Vườn Linh Thú) cho ${targetClsLabel}!`,
    );
  };

  return (
    <div className="space-y-6">
      <div className="rounded-2xl border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-[#161B22]">
        <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-100 pb-4 dark:border-slate-800">
          <div>
            <p className="text-xs font-semibold uppercase tracking-wider text-blue-600 dark:text-blue-400">
              Trình sinh đề chuẩn xác · Lọc theo Khối lớp & Tích chọn Chủ đề nguồn
            </p>
            <h1 className="mt-0.5 text-2xl font-extrabold text-slate-900 dark:text-white">
              Ma Trận Đề Thi Chuẩn GD&ĐT
            </h1>
          </div>
          <div className="flex items-center gap-5 text-right">
            <div>
              <p className="text-xs text-slate-500 dark:text-slate-400">Tổng số câu</p>
              <p className="font-mono-num text-xl font-extrabold text-slate-900 dark:text-white">
                {capacity.totalQuestions} câu
              </p>
            </div>
            <div>
              <p className="text-xs text-slate-500 dark:text-slate-400">Tổng thang điểm</p>
              <p className="font-mono-num text-xl font-extrabold text-blue-600 dark:text-blue-400">
                {capacity.totalPoints} đ
              </p>
            </div>
          </div>
        </div>

        {/* Grade Level + Multi-Topic Checkbox Source Picker */}
        <div className="mt-5 space-y-4 rounded-xl border border-blue-200/80 bg-blue-50/40 p-4 dark:border-blue-900/60 dark:bg-blue-950/20">
          {/* 1. Phân loại theo Khối lớp */}
          <div>
            <div className="flex items-center gap-2">
              <GraduationCap className="h-4 w-4 text-indigo-600 dark:text-indigo-400" />
              <p className="text-xs font-extrabold uppercase tracking-wider text-slate-800 dark:text-slate-100">
                Phân loại Khối lớp
              </p>
            </div>
            <div className="mt-2.5 flex flex-wrap gap-2" role="group" aria-label="Chọn Khối lớp cho Ma trận">
              <button
                type="button"
                onClick={() => handleSelectGrade('all')}
                className={`rounded-xl border px-3 py-1.5 text-xs font-bold transition ${
                  gradeFilter === 'all'
                    ? 'border-indigo-600 bg-indigo-600 text-white'
                    : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300'
                }`}
              >
                Tất cả khối ({state.questionBank.length})
              </button>
              {GRADE_LEVELS.map((grade) => {
                const active = gradeFilter === grade;
                return (
                  <button
                    key={grade}
                    type="button"
                    onClick={() => handleSelectGrade(grade)}
                    className={`rounded-xl border px-3 py-1.5 text-xs font-bold transition ${
                      active
                        ? 'border-indigo-600 bg-indigo-600 text-white'
                        : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300'
                    }`}
                  >
                    {grade}{' '}
                    <span className="font-mono-num opacity-80">({gradeCounts[grade] || 0})</span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* 2. Tích chọn nhiều chủ đề nguồn */}
          <div className="border-t border-blue-200/70 pt-3.5 dark:border-blue-900/50">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Filter className="h-4 w-4 text-blue-600 dark:text-blue-400" />
                <div>
                  <p className="text-xs font-extrabold uppercase tracking-wider text-slate-800 dark:text-slate-100">
                    Tích chọn các Chủ đề nguồn từ Ngân hàng câu hỏi ({validSelectedTopics.length}/
                    {availableTopics.length})
                  </p>
                  <p className="text-[11px] text-slate-600 dark:text-slate-400">
                    Chỉ hiển thị và lấy đúng các câu hỏi thuộc các chủ đề bạn tích chọn (không trộn chủ đề khác).
                  </p>
                </div>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={handleSelectAllTopics}
                  className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-xs font-bold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
                >
                  <CheckSquare className="h-3.5 w-3.5 text-blue-600" />
                  Chọn tất cả
                </button>
                <button
                  type="button"
                  onClick={handleClearAllTopics}
                  className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-xs font-bold text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300"
                >
                  <Square className="h-3.5 w-3.5 text-slate-400" />
                  Bỏ chọn hết
                </button>
              </div>
            </div>

            <div
              className="mt-3 grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3"
              role="group"
              aria-label="Tích chọn chủ đề nguồn cho Ma trận"
            >
              {availableTopics.map((t) => {
                const count = topicQuestionCounts.get(foldVietnamese(t)) || 0;
                const isChecked = validSelectedTopics.some(
                  (s) => foldVietnamese(s) === foldVietnamese(t),
                );
                return (
                  <label
                    key={t}
                    className={`flex cursor-pointer items-center justify-between gap-2 rounded-xl border px-3 py-2 text-xs font-bold transition ${
                      isChecked
                        ? 'border-blue-500 bg-white text-blue-900 shadow-2xs dark:border-blue-500 dark:bg-blue-950/50 dark:text-blue-200'
                        : 'border-slate-200 bg-white/70 text-slate-600 hover:bg-white dark:border-slate-700 dark:bg-slate-900/60 dark:text-slate-400'
                    }`}
                  >
                    <span className="flex min-w-0 items-center gap-2">
                      <input
                        type="checkbox"
                        checked={isChecked}
                        onChange={() => handleToggleTopicCheckbox(t)}
                        className="h-4 w-4 shrink-0 rounded border-slate-300 accent-blue-600"
                      />
                      <span className="truncate">{getTopicDisplayLabel(t)}</span>
                    </span>
                    <span className="font-mono-num shrink-0 rounded-md bg-slate-100 px-1.5 py-0.5 text-[11px] font-bold text-slate-600 dark:bg-slate-800 dark:text-slate-300">
                      {count} câu
                    </span>
                  </label>
                );
              })}
            </div>
          </div>

          {/* 3. Live Filtered Source Pool Preview (ONLY checked topics & grade) */}
          <div className="border-t border-blue-200/70 pt-3 dark:border-blue-900/50">
            <button
              type="button"
              onClick={() => setShowSourcePool((v) => !v)}
              className="flex w-full items-center justify-between text-left text-xs font-extrabold text-blue-900 dark:text-blue-200"
            >
              <span>
                Nguồn câu hỏi khớp với bộ lọc hiện tại:{' '}
                <span className="font-mono-num text-blue-600 dark:text-blue-400">
                  {matchingSourceQuestions.length} câu hỏi
                </span>
                {gradeFilter !== 'all' ? ` · ${gradeFilter}` : ''}
                {validSelectedTopics.length > 0
                  ? ` · ${validSelectedTopics.map(getTopicDisplayLabel).join(', ')}`
                  : ' · Chưa tích chọn chủ đề nào'}
              </span>
              {showSourcePool ? (
                <ChevronUp className="h-4 w-4 shrink-0" />
              ) : (
                <ChevronDown className="h-4 w-4 shrink-0" />
              )}
            </button>

            {showSourcePool && (
              <div
                data-testid="matrix-source-pool"
                className="mt-2.5 max-h-56 space-y-1.5 overflow-y-auto rounded-xl border border-slate-200/80 bg-white p-3 dark:border-slate-800 dark:bg-slate-900/70"
              >
                {validSelectedTopics.length === 0 ? (
                  <p className="py-4 text-center text-xs font-semibold text-amber-700 dark:text-amber-400">
                    Hãy tích chọn ít nhất 1 chủ đề ở trên để hiển thị câu hỏi nguồn từ Ngân hàng câu hỏi.
                  </p>
                ) : matchingSourceQuestions.length === 0 ? (
                  <p className="py-4 text-center text-xs text-slate-500 dark:text-slate-400">
                    Chưa có câu hỏi nào trong Ngân hàng khớp với{' '}
                    {gradeFilter !== 'all' ? `${gradeFilter} và ` : ''}các chủ đề đã tích chọn.
                  </p>
                ) : (
                  matchingSourceQuestions.map((q) => (
                    <div
                      key={q.id}
                      data-source-topic={q.topic}
                      data-source-grade={inferQuestionGradeLevel(q)}
                      className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-100 bg-slate-50/70 px-3 py-2 text-xs dark:border-slate-800 dark:bg-slate-950/40"
                    >
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-1.5 text-[11px] font-bold">
                          <span className="rounded bg-indigo-100 px-1.5 py-0.5 text-indigo-800 dark:bg-indigo-950 dark:text-indigo-300">
                            {inferQuestionGradeLevel(q)}
                          </span>
                          <span className="rounded bg-blue-100 px-1.5 py-0.5 text-blue-800 dark:bg-blue-950 dark:text-blue-300">
                            {getTopicDisplayLabel(q.topic)}
                          </span>
                          <span className="rounded bg-emerald-100 px-1.5 py-0.5 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300">
                            {inferQuestionCategoryTag(q)}
                          </span>
                          <span className="rounded bg-amber-100 px-1.5 py-0.5 text-amber-800 dark:bg-amber-950 dark:text-amber-300">
                            {LEVEL_LABELS[q.level]}
                          </span>
                        </div>
                        <QuestionContentBlock question={q} variant="compact" className="mt-1.5" />
                      </div>
                      <span className="shrink-0 text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                        {q.type === 'tf4' ? 'Đúng/Sai 4 ý' : 'Trắc nghiệm'}
                      </span>
                    </div>
                  ))
                )}
              </div>
            )}
          </div>
        </div>

        {/* Assignment Metadata */}
        <div className="mt-5 grid grid-cols-1 gap-3 md:grid-cols-12">
          <div className="md:col-span-5">
            <label
              htmlFor="matrix-exam-title"
              className="block text-xs font-semibold text-slate-500 dark:text-slate-400"
            >
              Tên đề thi / bài tập
            </label>
            <input
              id="matrix-exam-title"
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              className="mt-1 w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2 text-sm font-semibold text-slate-900 focus:border-blue-500 focus:bg-white focus:outline-hidden dark:border-slate-700 dark:bg-slate-900 dark:text-white"
            />
          </div>
          <div className="md:col-span-3">
            <label
              htmlFor="matrix-target-class"
              className="block text-xs font-semibold text-slate-500 dark:text-slate-400"
            >
              Giao cho lớp
            </label>
            <select
              id="matrix-target-class"
              value={effectiveClassId}
              onChange={(e) => setClassId(e.target.value)}
              className="mt-1 w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-sm font-medium text-slate-800 dark:border-slate-700 dark:bg-slate-900 dark:text-white"
            >
              <option value={ALL_CLASSES_ID}>
                Tất cả các lớp ({state.classes.length} lớp)
              </option>
              {state.classes.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          </div>
          <div className="md:col-span-2">
            <label
              htmlFor="matrix-exam-mode"
              className="block text-xs font-semibold text-slate-500 dark:text-slate-400"
            >
              Chế độ
            </label>
            <select
              id="matrix-exam-mode"
              value={mode}
              onChange={(e) => setMode(e.target.value as AssignmentMode)}
              className="mt-1 w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-sm font-medium text-slate-800 dark:border-slate-700 dark:bg-slate-900 dark:text-white"
            >
              <option value="exam">Kiểm tra</option>
              <option value="practice">Ôn luyện</option>
              <option value="homework">Bài về nhà</option>
            </select>
          </div>
          <div className="md:col-span-2">
            <label
              htmlFor="matrix-exam-duration"
              className="block text-xs font-semibold text-slate-500 dark:text-slate-400"
            >
              Thời gian (phút)
            </label>
            <input
              id="matrix-exam-duration"
              type="number"
              min={5}
              max={90}
              value={duration}
              onChange={(e) => setDuration(Number(e.target.value) || 15)}
              className="mt-1 w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 font-mono-num text-sm font-bold text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-white"
            />
          </div>
          <div className="md:col-span-6">
            <label
              htmlFor="matrix-reward-xp"
              className="flex items-center gap-1 text-xs font-semibold text-slate-500 dark:text-slate-400"
            >
              <Sparkles className="h-3.5 w-3.5 text-blue-500" />
              Thưởng tối đa XP (Vườn Linh Thú & Lò ấp trứng)
            </label>
            <input
              id="matrix-reward-xp"
              type="number"
              min={15}
              max={500}
              step={5}
              value={rewardXp}
              onChange={(e) => setRewardXp(Math.max(15, Number(e.target.value) || 60))}
              className="mt-1 w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 font-mono-num text-sm font-bold text-blue-700 dark:border-slate-700 dark:bg-slate-900 dark:text-blue-300"
            />
          </div>
          <div className="md:col-span-6">
            <label
              htmlFor="matrix-reward-coins"
              className="flex items-center gap-1 text-xs font-semibold text-slate-500 dark:text-slate-400"
            >
              <Coins className="h-3.5 w-3.5 text-amber-500" />
              Thưởng tối đa Xu (Cửa hàng Vườn Linh Thú)
            </label>
            <input
              id="matrix-reward-coins"
              type="number"
              min={10}
              max={300}
              step={5}
              value={rewardCoins}
              onChange={(e) => setRewardCoins(Math.max(10, Number(e.target.value) || 30))}
              className="mt-1 w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 font-mono-num text-sm font-bold text-amber-700 dark:border-slate-700 dark:bg-slate-900 dark:text-amber-300"
            />
          </div>
        </div>

        {/* Matrix Rows Table */}
        <div className="mt-6 overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead>
              <tr className="border-b border-slate-100 text-xs font-semibold text-slate-500 dark:border-slate-800 dark:text-slate-400">
                <th className="pb-2.5 pr-3">Chủ đề câu hỏi</th>
                <th className="px-2 pb-2.5">Mức độ</th>
                <th className="px-2 pb-2.5">Dạng câu</th>
                <th className="px-2 pb-2.5">Số câu</th>
                <th className="px-2 pb-2.5">Điểm/câu</th>
                <th className="px-2 pb-2.5">Kho đúng nguồn</th>
                <th className="pb-2.5 pl-2 text-right">Xóa</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {rows.map((row) => {
                const capRow = capacity.rows.find((c) => c.rowId === row.id);
                const ok = capRow ? capRow.shortageOne === 0 : true;
                const rowTopicInSelected =
                  row.topic === MATRIX_ANY_SELECTED_TOPIC ||
                  validSelectedTopics.some((t) => foldVietnamese(t) === foldVietnamese(row.topic));
                const effectiveSelectValue = rowTopicInSelected
                  ? row.topic
                  : MATRIX_ANY_SELECTED_TOPIC;
                return (
                  <tr key={row.id}>
                    <td className="py-2.5 pr-3">
                      <select
                        aria-label="Chủ đề dòng ma trận"
                        disabled={validSelectedTopics.length === 0}
                        value={effectiveSelectValue}
                        onChange={(e) => handleUpdateRow(row.id, { topic: e.target.value })}
                        className="w-full rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs font-semibold text-slate-800 disabled:opacity-60 dark:border-slate-700 dark:bg-slate-900 dark:text-white"
                      >
                        <option value={MATRIX_ANY_SELECTED_TOPIC}>
                          Tất cả chủ đề đã tích ({matchingSourceQuestions.length} câu)
                        </option>
                        {validSelectedTopics.map((t) => {
                          const cnt = topicQuestionCounts.get(foldVietnamese(t)) || 0;
                          return (
                            <option key={t} value={t}>
                              {getTopicDisplayLabel(t)} ({cnt} câu)
                            </option>
                          );
                        })}
                      </select>
                    </td>
                    <td className="px-2 py-2.5">
                      <select
                        value={row.level}
                        onChange={(e) =>
                          handleUpdateRow(row.id, { level: e.target.value as CognitiveLevel })
                        }
                        className="rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs font-semibold text-slate-800 dark:border-slate-700 dark:bg-slate-900 dark:text-white"
                      >
                        {(['nb', 'th', 'vd', 'vdc'] as const).map((l) => (
                          <option key={l} value={l}>
                            {LEVEL_LABELS[l]}
                          </option>
                        ))}
                      </select>
                    </td>
                    <td className="px-2 py-2.5">
                      <select
                        value={row.type}
                        onChange={(e) =>
                          handleUpdateRow(row.id, { type: e.target.value as QuestionType })
                        }
                        className="rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs font-semibold text-slate-800 dark:border-slate-700 dark:bg-slate-900 dark:text-white"
                      >
                        <option value="mcq">Trắc nghiệm</option>
                        <option value="tf4">Đúng/Sai 4 ý</option>
                      </select>
                    </td>
                    <td className="px-2 py-2.5">
                      <input
                        type="number"
                        min={1}
                        max={20}
                        value={row.count}
                        onChange={(e) =>
                          handleUpdateRow(row.id, { count: Math.max(1, Number(e.target.value) || 1) })
                        }
                        className="w-16 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 font-mono-num text-xs font-bold dark:border-slate-700 dark:bg-slate-900 dark:text-white"
                      />
                    </td>
                    <td className="px-2 py-2.5">
                      <input
                        type="number"
                        step={0.5}
                        min={0.5}
                        max={5}
                        value={row.pointsPerQuestion}
                        onChange={(e) =>
                          handleUpdateRow(row.id, {
                            pointsPerQuestion: Math.max(0.5, Number(e.target.value) || 1),
                          })
                        }
                        className="w-16 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 font-mono-num text-xs font-bold dark:border-slate-700 dark:bg-slate-900 dark:text-white"
                      />
                    </td>
                    <td className="px-2 py-2.5 font-mono-num text-xs font-bold">
                      <span
                        className={
                          ok
                            ? 'text-emerald-600 dark:text-emerald-400'
                            : 'text-amber-600 dark:text-amber-400'
                        }
                      >
                        {capRow?.exactAvailable ?? 0} khớp mức · {capRow?.topicAvailable ?? 0} trong nguồn
                      </span>
                    </td>
                    <td className="py-2.5 pl-2 text-right">
                      <button
                        type="button"
                        disabled={rows.length <= 1}
                        onClick={() => {
                          setRows((prev) => prev.filter((r) => r.id !== row.id));
                          setPreview(null);
                          setPublishedNotice('');
                        }}
                        className="rounded-lg p-1.5 text-slate-400 hover:text-rose-600 disabled:opacity-30"
                        aria-label="Xóa dòng ma trận"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>

        <div className="mt-5 flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 pt-4 dark:border-slate-800">
          <button
            type="button"
            onClick={handleAddRow}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 px-3.5 py-2 text-xs font-bold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
          >
            <Plus className="h-3.5 w-3.5" />
            Thêm dòng ma trận
          </button>

          <div className="flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              disabled={validSelectedTopics.length === 0}
              onClick={handleGenerate}
              className="inline-flex items-center gap-1.5 rounded-xl border border-blue-600 px-4 py-2 text-xs font-bold text-blue-600 hover:bg-blue-50 disabled:cursor-not-allowed disabled:opacity-50 dark:border-blue-400 dark:text-blue-400 dark:hover:bg-blue-950/50"
            >
              <Shuffle className="h-3.5 w-3.5" />
              Trộn đề xem trước
            </button>
            <button
              type="button"
              disabled={validSelectedTopics.length === 0}
              onClick={handlePublish}
              className="inline-flex items-center gap-1.5 rounded-xl bg-blue-600 px-5 py-2 text-xs font-bold text-white hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-50"
            >
              <Send className="h-3.5 w-3.5" />
              Phát hành cho lớp
            </button>
          </div>
        </div>

        {/* Strict Topic Shortage Alert */}
        {shortages.length > 0 && (
          <div className="mt-4 flex items-start gap-2.5 rounded-xl border border-amber-200 bg-amber-50/80 px-4 py-3 text-xs text-amber-900 dark:border-amber-900/60 dark:bg-amber-950/30 dark:text-amber-200">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600 dark:text-amber-400" />
            <div className="space-y-1">
              <p className="font-extrabold">
                Một số dòng ma trận vượt quá số câu hiện có trong nguồn đã chọn:
              </p>
              {shortages.map((s) => (
                <p key={s.rowId}>
                  •{' '}
                  <strong>
                    {s.topic === MATRIX_ANY_SELECTED_TOPIC
                      ? 'Các chủ đề đã tích chọn'
                      : `Chủ đề ${getTopicDisplayLabel(s.topic)}`}
                  </strong>{' '}
                  ({s.type === 'tf4' ? 'Đúng/Sai 4 ý' : 'Trắc nghiệm'}): yêu cầu {s.requested} câu,
                  nguồn hiện có <strong>{s.picked} câu</strong> (giữ nghiêm không trộn câu ngoài khối/chủ đề đã chọn).
                </p>
              ))}
            </div>
          </div>
        )}

        {publishedNotice && (
          <div className="mt-4 flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50/70 px-4 py-3 text-xs font-bold text-emerald-800 dark:border-emerald-900 dark:bg-emerald-950/40 dark:text-emerald-300">
            <CheckCircle2 className="h-4 w-4 shrink-0" />
            <span>{publishedNotice}</span>
          </div>
        )}
      </div>

      {/* Generated Exam Preview */}
      {preview !== null && (
        <section className="rounded-2xl border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-[#161B22]">
          <h2 className="text-base font-extrabold text-slate-900 dark:text-white">
            Bản xem trước đề vừa trộn ({preview.length} câu đúng nguồn đã chọn · Đã đảo đáp án A/B/C/D)
          </h2>
          {preview.length === 0 ? (
            <p className="mt-3 text-xs font-semibold text-amber-700 dark:text-amber-400">
              Không tìm thấy câu hỏi nào khớp với Khối lớp và các Chủ đề đã tích chọn. Hãy kiểm tra lại lựa chọn hoặc thêm câu hỏi trong Ngân hàng câu hỏi.
            </p>
          ) : (
            <div className="mt-4 divide-y divide-slate-100 dark:divide-slate-800">
              {preview.map((q) => (
                <div key={q.questionNumber} className="py-3.5 first:pt-0 last:pb-0">
                  <p className="text-xs font-semibold text-slate-500 dark:text-slate-400">
                    Câu {q.questionNumber} ·{' '}
                    <span className="font-bold text-indigo-700 dark:text-indigo-400">
                      {inferQuestionGradeLevel(q)}
                    </span>{' '}
                    ·{' '}
                    <strong className="text-blue-700 dark:text-blue-400">
                      {getTopicDisplayLabel(q.topic)}
                    </strong>{' '}
                    · {LEVEL_LABELS[q.level]} ·{' '}
                    <span className="font-mono-num">{q.pointsPerQuestion} điểm</span>
                  </p>
                  <QuestionContentBlock question={q} className="mt-2" />
                  {q.type === 'mcq' && q.options && (
                    <div className="mt-2 grid grid-cols-2 gap-1.5 text-xs text-slate-700 dark:text-slate-300">
                      {(['A', 'B', 'C', 'D'] as const).map((l) => (
                        <p key={l}>
                          <strong>{l}.</strong> {q.options![l]}
                        </p>
                      ))}
                    </div>
                  )}
                  <p className="mt-1.5 text-xs font-bold text-emerald-700 dark:text-emerald-400">
                    Đáp án sau khi đảo: {formatCorrectAnswer(q)}
                  </p>
                </div>
              ))}
            </div>
          )}
        </section>
      )}

      {/* Published Assignments Management List */}
      <section
        aria-label="Danh sách bài kiểm tra đã phát hành"
        className="rounded-2xl border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-[#161B22]"
      >
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-4 dark:border-slate-800">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-blue-50 text-blue-600 dark:bg-blue-950/60 dark:text-blue-400">
              <ClipboardList className="h-5 w-5" />
            </div>
            <div>
              <h2 className="text-base font-extrabold text-slate-900 dark:text-white">
                Bài kiểm tra đã phát hành cho học sinh ({state.assignments.length})
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Mọi đề thi hiển thị dưới đây đều đang mở cho học sinh đúng lớp vào làm bài trực tiếp.
              </p>
            </div>
          </div>
        </div>

        {state.assignments.length === 0 ? (
          <p className="py-8 text-center text-xs font-semibold text-slate-500 dark:text-slate-400">
            Chưa có bài kiểm tra nào được phát hành. Hãy chọn chủ đề nguồn ở trên và bấm &ldquo;Phát hành cho lớp&rdquo;.
          </p>
        ) : (
          <div className="mt-4 divide-y divide-slate-100 dark:divide-slate-800">
            {[...state.assignments]
              .sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0))
              .map((asg) => {
                const subCount = state.submissions.filter((s) => s.assignmentId === asg.id).length;
                const targetLabel = getAssignmentTargetClassLabel(asg.classId, state.classes);
                const rewardPot = getAssignmentRewardPotential(asg);
                const totalPts =
                  Math.round(
                    asg.questions.reduce((sum, q) => sum + q.pointsPerQuestion, 0) * 100,
                  ) / 100;
                const isConfirming = confirmDeleteAsgId === asg.id;

                return (
                  <div
                    key={asg.id}
                    className="flex flex-col gap-3 py-4 first:pt-0 last:pb-0 sm:flex-row sm:items-center sm:justify-between"
                  >
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2 text-xs font-bold">
                        <span className="rounded-md bg-blue-50 px-2 py-0.5 text-blue-700 dark:bg-blue-950/60 dark:text-blue-300">
                          {MODE_LABELS[asg.mode]}
                        </span>
                        <span className="inline-flex items-center gap-1 rounded-md bg-emerald-50 px-2 py-0.5 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300">
                          <Users className="h-3 w-3" />
                          {targetLabel}
                        </span>
                        <span className="text-slate-400">·</span>
                        <span className="font-semibold text-slate-500 dark:text-slate-400">
                          {asg.dueDateLabel}
                        </span>
                      </div>
                      <h3 className="mt-1.5 text-sm font-extrabold text-slate-900 dark:text-white">
                        {asg.title}
                      </h3>
                      <div className="mt-1.5 flex flex-wrap items-center gap-4 text-xs font-semibold text-slate-500 dark:text-slate-400">
                        <span className="inline-flex items-center gap-1">
                          <FileText className="h-3.5 w-3.5" />
                          <span className="font-mono-num">{asg.questions.length}</span> câu
                        </span>
                        <span className="inline-flex items-center gap-1">
                          <Clock className="h-3.5 w-3.5" />
                          <span className="font-mono-num">{asg.durationMinutes}</span> phút
                        </span>
                        <span className="font-mono-num">Thang {totalPts} điểm</span>
                        <span className="font-mono-num inline-flex items-center gap-1 font-bold text-amber-600 dark:text-amber-400">
                          <Sparkles className="h-3.5 w-3.5 text-blue-500" />+{rewardPot.maxXp} XP · +{rewardPot.maxCoins} xu
                        </span>
                        <span className="font-mono-num text-blue-600 dark:text-blue-400">
                          {subCount} lượt học sinh đã nộp
                        </span>
                      </div>
                    </div>

                    {onDeleteAssignment && (
                      <div className="shrink-0">
                        {isConfirming ? (
                          <div className="flex items-center gap-2">
                            <button
                              type="button"
                              onClick={() => {
                                onDeleteAssignment(asg.id);
                                setConfirmDeleteAsgId(null);
                              }}
                              className="rounded-lg bg-rose-600 px-3 py-1.5 text-xs font-bold text-white hover:bg-rose-700"
                            >
                              Xác nhận xóa
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteAsgId(null)}
                              className="rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs font-bold text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300"
                            >
                              Hủy
                            </button>
                          </div>
                        ) : (
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteAsgId(asg.id)}
                            aria-label={`Xóa bài kiểm tra ${asg.title}`}
                            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 px-3 py-1.5 text-xs font-bold text-slate-600 transition hover:border-rose-300 hover:bg-rose-50 hover:text-rose-700 dark:border-slate-700 dark:text-slate-300 dark:hover:border-rose-800 dark:hover:bg-rose-950/40 dark:hover:text-rose-300"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                            Xóa đề
                          </button>
                        )}
                      </div>
                    )}
                  </div>
                );
              })}
          </div>
        )}
      </section>
    </div>
  );
}
