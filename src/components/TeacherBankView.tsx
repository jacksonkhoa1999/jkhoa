import { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  BookOpen,
  CheckCircle2,
  FolderPlus,
  GraduationCap,
  HelpCircle,
  Layers,
  Plus,
  RotateCcw,
  Search,
  Tag,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import type {
  AppState,
  CognitiveLevel,
  GradeLevel,
  QuestionBankItem,
  QuestionCategoryTag,
  QuestionType,
} from '../types';
import {
  filterQuestionBank,
  foldVietnamese,
  formatCorrectAnswer,
  getAvailableTopics,
  getTopicDisplayLabel,
  getTopicsForGrade,
  GRADE_LEVELS,
  inferQuestionCategoryTag,
  inferQuestionGradeLevel,
  LEVEL_LABELS,
  QUESTION_CATEGORY_TAGS,
} from '../lib/engine';
import { sfx } from '../lib/audio';
import { BulkQuestionImportPanel } from './BulkQuestionImportPanel';
import { QuestionContentBlock } from './QuestionContentBlock';

interface TeacherBankViewProps {
  state: AppState;
  onAddQuestion: (q: QuestionBankItem) => void;
  onAddQuestions: (items: QuestionBankItem[]) => void;
  onDeleteQuestion: (id: string) => void;
  onAddTopic: (topic: string, gradeLevel?: GradeLevel) => void;
  onDeleteTopics: (topics: string[], gradeLevel?: string) => void;
  onDeleteAllTopics: (gradeLevel?: string) => void;
  onClearTopicQuestions: (topic: string, gradeLevel?: string) => void;
  onAssignTopicToQuestions: (questionIds: string[], topic: string) => void;
  onUpdateQuestionTags: (
    questionIds: string[],
    patch: {
      gradeLevel?: GradeLevel;
      topic?: string;
      categoryTag?: QuestionCategoryTag;
      level?: CognitiveLevel;
    },
  ) => void;
  onCreateMatrixForTopic: (topic: string) => void;
}

type ConfirmModalState =
  | {
      kind: 'delete-selected-topics';
      topics: string[];
      affectedQuestions: number;
      gradeScope: string;
    }
  | {
      kind: 'delete-all-topics';
      totalTopics: number;
      totalQuestions: number;
      gradeScope: string;
    }
  | {
      kind: 'clear-topic-questions';
      topic: string;
      gradeFilter: string;
      scopedQuestions: number;
      totalQuestionsInTopic: number;
    };

const LEVELS_ORDER: readonly CognitiveLevel[] = ['nb', 'th', 'vd', 'vdc'] as const;

export function TeacherBankView({
  state,
  onAddQuestion,
  onAddQuestions,
  onDeleteQuestion,
  onAddTopic,
  onDeleteTopics,
  onDeleteAllTopics,
  onClearTopicQuestions,
  onUpdateQuestionTags,
  onCreateMatrixForTopic,
}: TeacherBankViewProps) {
  const availableTopics = useMemo(
    () =>
      getAvailableTopics(
        state.questionBank,
        state.questionTopics,
        state.vocabSets,
        state.hiddenQuestionTopics,
      ),
    [state.questionBank, state.questionTopics, state.vocabSets, state.hiddenQuestionTopics],
  );

  // Cascading Filter State:
  // Khối lớp -> 1. Chủ đề -> 2. Loại câu hỏi -> 3. Mức độ
  const [gradeFilter, setGradeFilter] = useState<string>('all');
  const [topicFilter, setTopicFilter] = useState<string>('all');
  const [categoryFilter, setCategoryFilter] = useState<string>('all');
  const [levelFilter, setLevelFilter] = useState<string>('all');
  const [typeFilter, setTypeFilter] = useState<string>('all');
  const [query, setQuery] = useState('');
  const [composerOpen, setComposerOpen] = useState(false);
  const [bulkOpen, setBulkOpen] = useState(false);

  // Create & manage topics state
  const [newTopicInput, setNewTopicInput] = useState('');
  const [newTopicGrade, setNewTopicGrade] = useState<GradeLevel>('Khối 10');
  const [topicNotice, setTopicNotice] = useState('');
  const [checkedTopicKeys, setCheckedTopicKeys] = useState<Set<string>>(new Set());
  const [confirmModal, setConfirmModal] = useState<ConfirmModalState | null>(null);

  // Topics strictly scoped to the selected Khối lớp (or all topics when gradeFilter === 'all')
  const visibleTopics = useMemo(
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

  // Multi-select questions for batch classification updates
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [batchTargetGrade, setBatchTargetGrade] = useState<string>('');
  const [batchTargetTopic, setBatchTargetTopic] = useState<string>('');
  const [batchTargetCategory, setBatchTargetCategory] = useState<string>('');
  const [batchTargetLevel, setBatchTargetLevel] = useState<string>('');

  // Composer form state
  const [gradeLevel, setGradeLevel] = useState<GradeLevel>('Khối 10');
  const [categoryTag, setCategoryTag] = useState<QuestionCategoryTag>('Từ vựng');
  const [topic, setTopic] = useState<string>(availableTopics[0] || 'Grammar & Tenses');
  const [customTopicDraft, setCustomTopicDraft] = useState('');
  const [level, setLevel] = useState<CognitiveLevel>('nb');
  const [qType, setQType] = useState<QuestionType>('mcq');
  const [passage, setPassage] = useState('');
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

  // Counts per Khối lớp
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

  // Slice scoped by Khối lớp
  const afterGradeSlice = useMemo(
    () => filterQuestionBank(state.questionBank, { gradeLevel: gradeFilter }),
    [state.questionBank, gradeFilter],
  );

  // Step 1 counts: questions per Chủ đề inside selected Khối lớp
  const topicCounts = useMemo(() => {
    const map = new Map<string, number>();
    for (const q of afterGradeSlice) {
      const key = foldVietnamese(q.topic);
      map.set(key, (map.get(key) || 0) + 1);
    }
    return map;
  }, [afterGradeSlice]);

  // Step 1 slice (Khối lớp + 1. Chủ đề)
  const afterTopicSlice = useMemo(
    () =>
      filterQuestionBank(state.questionBank, {
        gradeLevel: gradeFilter,
        topic: topicFilter,
      }),
    [state.questionBank, gradeFilter, topicFilter],
  );

  // Step 2 counts: 2. Loại câu hỏi inside current Khối lớp + Chủ đề scope
  const categoryCounts = useMemo(() => {
    const counts: Record<QuestionCategoryTag, number> = {
      'Từ vựng': 0,
      'Ngữ pháp': 0,
      'Sắp xếp trật tự câu': 0,
      'Đoạn văn': 0,
    };
    for (const q of afterTopicSlice) {
      const cat = inferQuestionCategoryTag(q);
      counts[cat] += 1;
    }
    return counts;
  }, [afterTopicSlice]);

  // Step 2 slice (Khối lớp + 1. Chủ đề + 2. Loại câu hỏi)
  const afterCategorySlice = useMemo(
    () =>
      filterQuestionBank(state.questionBank, {
        gradeLevel: gradeFilter,
        topic: topicFilter,
        categoryTag: categoryFilter,
      }),
    [state.questionBank, gradeFilter, topicFilter, categoryFilter],
  );

  // Step 3 counts: 3. Mức độ inside current Khối lớp + Chủ đề + Loại câu hỏi scope
  const levelStepCounts = useMemo(() => {
    const counts: Record<CognitiveLevel, number> = { nb: 0, th: 0, vd: 0, vdc: 0 };
    for (const q of afterCategorySlice) {
      counts[q.level] += 1;
    }
    return counts;
  }, [afterCategorySlice]);

  // Final filtered list
  const filtered = useMemo(
    () =>
      filterQuestionBank(state.questionBank, {
        gradeLevel: gradeFilter,
        topic: topicFilter,
        categoryTag: categoryFilter,
        level: levelFilter,
        type: typeFilter,
        query,
      }),
    [state.questionBank, gradeFilter, topicFilter, categoryFilter, levelFilter, typeFilter, query],
  );

  const visibleSelectedIds = useMemo(
    () => filtered.filter((q) => selectedIds.has(q.id)).map((q) => q.id),
    [filtered, selectedIds],
  );

  const checkedTopicNames = useMemo(
    () => visibleTopics.filter((t) => checkedTopicKeys.has(foldVietnamese(t))),
    [visibleTopics, checkedTopicKeys],
  );

  const checkedTopicsAffectedQuestions = useMemo(() => {
    if (checkedTopicNames.length === 0) return 0;
    const keySet = new Set(checkedTopicNames.map((t) => foldVietnamese(t)));
    return afterGradeSlice.filter((q) => keySet.has(foldVietnamese(q.topic))).length;
  }, [checkedTopicNames, afterGradeSlice]);

  const totalQuestionsInSelectedTopic = useMemo(() => {
    if (topicFilter === 'all') return 0;
    const key = foldVietnamese(topicFilter);
    return state.questionBank.filter((q) => foldVietnamese(q.topic) === key).length;
  }, [topicFilter, state.questionBank]);

  const allTopicsChecked =
    visibleTopics.length > 0 && checkedTopicNames.length === visibleTopics.length;

  const hasActiveFilters =
    gradeFilter !== 'all' ||
    topicFilter !== 'all' ||
    categoryFilter !== 'all' ||
    levelFilter !== 'all' ||
    typeFilter !== 'all' ||
    query.trim().length > 0;

  const showNotice = (msg: string) => {
    setTopicNotice(msg);
    window.setTimeout(() => setTopicNotice(''), 4500);
  };

  const handleSelectGrade = (nextGrade: string) => {
    setGradeFilter(nextGrade);
    setCheckedTopicKeys(new Set());
    if (nextGrade !== 'all') {
      const typedGrade = nextGrade as GradeLevel;
      setGradeLevel(typedGrade);
      setNewTopicGrade(typedGrade);
    }
    if (topicFilter !== 'all') {
      const nextTopics = getTopicsForGrade(
        state.questionBank,
        state.questionTopics,
        state.vocabSets,
        state.hiddenQuestionTopics,
        state.questionTopicGrades,
        nextGrade,
      );
      const stillValid = nextTopics.some(
        (t) => foldVietnamese(t) === foldVietnamese(topicFilter),
      );
      if (!stillValid) {
        setTopicFilter('all');
      }
    }
  };

  const handleResetFilters = () => {
    setGradeFilter('all');
    setTopicFilter('all');
    setCategoryFilter('all');
    setLevelFilter('all');
    setTypeFilter('all');
    setQuery('');
    setCheckedTopicKeys(new Set());
  };

  const handleCreateTopic = (e: React.FormEvent) => {
    e.preventDefault();
    const clean = newTopicInput.trim();
    if (!clean) return;
    const targetGrade: GradeLevel =
      gradeFilter !== 'all' ? (gradeFilter as GradeLevel) : newTopicGrade;
    onAddTopic(clean, targetGrade);
    setTopicFilter(clean);
    setCategoryFilter('all');
    setLevelFilter('all');
    setTopic(clean);
    setGradeLevel(targetGrade);
    setNewTopicInput('');
    sfx.correct();
    showNotice(
      `Đã thêm chủ đề "${clean}" vào ${targetGrade}. Bạn có thể bấm "Thêm câu hỏi mới" để soạn câu hỏi cho chủ đề này.`,
    );
  };

  const handleToggleCheckedTopic = (topicName: string) => {
    const key = foldVietnamese(topicName);
    setCheckedTopicKeys((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  };

  const handleToggleAllCheckedTopics = () => {
    if (allTopicsChecked) {
      setCheckedTopicKeys(new Set());
    } else {
      setCheckedTopicKeys(new Set(visibleTopics.map((t) => foldVietnamese(t))));
    }
  };

  const handleConfirmDeleteSelectedTopics = () => {
    if (!confirmModal || confirmModal.kind !== 'delete-selected-topics') return;
    const { topics, affectedQuestions, gradeScope } = confirmModal;
    const deletedKeys = new Set(topics.map((t) => foldVietnamese(t)));
    onDeleteTopics(topics, gradeScope);
    setCheckedTopicKeys(new Set());
    setSelectedIds(new Set());
    if (topicFilter !== 'all' && deletedKeys.has(foldVietnamese(topicFilter))) {
      setTopicFilter('all');
    }
    setConfirmModal(null);
    sfx.pop();
    const scopeText = gradeScope !== 'all' ? ` (${gradeScope})` : '';
    showNotice(
      `Đã xoá ${topics.length} chủ đề đã chọn${scopeText}${affectedQuestions > 0 ? ` cùng ${affectedQuestions} câu hỏi thuộc các chủ đề này` : ''}.`,
    );
  };

  const handleConfirmDeleteAllTopics = () => {
    if (!confirmModal || confirmModal.kind !== 'delete-all-topics') return;
    const { totalTopics, totalQuestions, gradeScope } = confirmModal;
    onDeleteAllTopics(gradeScope);
    setCheckedTopicKeys(new Set());
    setSelectedIds(new Set());
    setTopicFilter('all');
    setCategoryFilter('all');
    setLevelFilter('all');
    setConfirmModal(null);
    sfx.pop();
    const scopeText = gradeScope !== 'all' ? ` của ${gradeScope}` : ' hiện có';
    showNotice(
      `Đã xoá toàn bộ ${totalTopics} chủ đề${scopeText}${totalQuestions > 0 ? ` và ${totalQuestions} câu hỏi` : ''}.`,
    );
  };

  const handleConfirmClearTopicQuestions = (scopedGrade?: string) => {
    if (!confirmModal || confirmModal.kind !== 'clear-topic-questions') return;
    const { topic: targetTopic, scopedQuestions, totalQuestionsInTopic } = confirmModal;
    const removedCount = scopedGrade && scopedGrade !== 'all' ? scopedQuestions : totalQuestionsInTopic;
    onClearTopicQuestions(targetTopic, scopedGrade);
    setSelectedIds(new Set());
    setConfirmModal(null);
    sfx.pop();
    const scopeLabel = scopedGrade && scopedGrade !== 'all' ? ` (${scopedGrade})` : '';
    showNotice(
      `Đã xoá toàn bộ ${removedCount} câu hỏi trong chủ đề "${getTopicDisplayLabel(targetTopic)}"${scopeLabel}.`,
    );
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

  const handleBatchUpdate = () => {
    if (visibleSelectedIds.length === 0) return;
    const patch: {
      gradeLevel?: GradeLevel;
      topic?: string;
      categoryTag?: QuestionCategoryTag;
      level?: CognitiveLevel;
    } = {};
    if (batchTargetGrade) patch.gradeLevel = batchTargetGrade as GradeLevel;
    if (batchTargetTopic) patch.topic = batchTargetTopic;
    if (batchTargetCategory) patch.categoryTag = batchTargetCategory as QuestionCategoryTag;
    if (batchTargetLevel) patch.level = batchTargetLevel as CognitiveLevel;
    if (!patch.gradeLevel && !patch.topic && !patch.categoryTag && !patch.level) return;

    onUpdateQuestionTags(visibleSelectedIds, patch);
    setSelectedIds(new Set());
    setBatchTargetGrade('');
    setBatchTargetTopic('');
    setBatchTargetCategory('');
    setBatchTargetLevel('');
    sfx.complete();
    setTopicNotice(`Đã cập nhật phân loại cho ${visibleSelectedIds.length} câu hỏi đã chọn.`);
    window.setTimeout(() => setTopicNotice(''), 3500);
  };

  const handleOpenComposer = () => {
    if (!composerOpen) {
      setBulkOpen(false);
      if (gradeFilter !== 'all') setGradeLevel(gradeFilter as GradeLevel);
      if (topicFilter !== 'all') setTopic(topicFilter);
      if (categoryFilter !== 'all') setCategoryTag(categoryFilter as QuestionCategoryTag);
      if (levelFilter !== 'all') setLevel(levelFilter as CognitiveLevel);
    }
    setComposerOpen((o) => !o);
  };

  const handleOpenBulkImport = () => {
    if (!bulkOpen) {
      setComposerOpen(false);
    }
    setBulkOpen((o) => !o);
  };

  const handleBulkImportComplete = (items: QuestionBankItem[]) => {
    if (!items.length) return;
    onAddQuestions(items);
    setBulkOpen(false);
    setTopicNotice(`Đã thêm hàng loạt ${items.length} câu hỏi mới vào Ngân hàng câu hỏi.`);
    window.setTimeout(() => setTopicNotice(''), 4500);
  };

  const handleAdd = (e: React.FormEvent) => {
    e.preventDefault();
    if (!prompt.trim()) return;
    if (categoryTag === 'Đoạn văn' && !passage.trim()) return;
    if (qType === 'mcq' && (!optA.trim() || !optB.trim())) return;
    if (qType === 'tf4' && (!stmtA.trim() || !stmtB.trim())) return;

    const chosenTopic =
      customTopicDraft.trim() || topic.trim() || availableTopics[0] || 'Grammar & Tenses';
    const cleanPassage = categoryTag === 'Đoạn văn' ? passage.trim() || undefined : undefined;

    const item: QuestionBankItem =
      qType === 'mcq'
        ? {
            id: `q-custom-${Date.now()}`,
            subject: 'Tiếng Anh',
            gradeLevel,
            topic: chosenTopic,
            categoryTag,
            level,
            type: 'mcq',
            passage: cleanPassage,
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
            gradeLevel,
            topic: chosenTopic,
            categoryTag,
            level,
            type: 'tf4',
            passage: cleanPassage,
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
    setTopic(chosenTopic);
    setCustomTopicDraft('');
    setPassage('');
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
    setTopicNotice(
      `Đã lưu câu hỏi mới: ${gradeLevel} · ${getTopicDisplayLabel(chosenTopic)} · ${categoryTag} · ${LEVEL_LABELS[level]}.`,
    );
    window.setTimeout(() => setTopicNotice(''), 4000);
  };

  const totalAfterCategory = Math.max(1, afterCategorySlice.length);

  return (
    <div className="space-y-6">
      {/* Header + Structured Filter Panel */}
      <div className="rounded-2xl border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-[#161B22]">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <p className="text-xs font-semibold uppercase tracking-wider text-blue-600 dark:text-blue-400">
              Phân loại theo Khối lớp · 1. Chủ đề · 2. Loại câu hỏi · 3. Mức độ
            </p>
            <h1 className="mt-1 text-2xl font-extrabold text-slate-900 dark:text-white">
              Ngân Hàng Câu Hỏi ({state.questionBank.length} câu · {availableTopics.length} chủ đề)
            </h1>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {topicFilter !== 'all' && (
              <>
                <button
                  type="button"
                  disabled={totalQuestionsInSelectedTopic === 0}
                  onClick={() =>
                    setConfirmModal({
                      kind: 'clear-topic-questions',
                      topic: topicFilter,
                      gradeFilter,
                      scopedQuestions: afterTopicSlice.length,
                      totalQuestionsInTopic: totalQuestionsInSelectedTopic,
                    })
                  }
                  className="inline-flex items-center gap-1.5 rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs font-bold text-rose-700 hover:bg-rose-100 disabled:cursor-not-allowed disabled:opacity-50 dark:border-rose-900/70 dark:bg-rose-950/50 dark:text-rose-300 dark:hover:bg-rose-950/80"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  Xoá toàn bộ câu hỏi trong chủ đề ({afterTopicSlice.length})
                </button>
                <button
                  type="button"
                  onClick={() => onCreateMatrixForTopic(topicFilter)}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-emerald-300 bg-emerald-50 px-3.5 py-2.5 text-xs font-bold text-emerald-800 hover:bg-emerald-100 dark:border-emerald-800 dark:bg-emerald-950/50 dark:text-emerald-300"
                >
                  Tạo đề ma trận từ chủ đề này
                  <ArrowRight className="h-3.5 w-3.5" />
                </button>
              </>
            )}
            <button
              type="button"
              onClick={handleOpenBulkImport}
              className="inline-flex items-center gap-1.5 rounded-xl border border-blue-200 bg-blue-50 px-3.5 py-2.5 text-xs font-bold text-blue-700 hover:bg-blue-100 dark:border-blue-800 dark:bg-blue-950/60 dark:text-blue-300"
            >
              <Upload className="h-4 w-4" />
              {bulkOpen ? 'Đóng nhập hàng loạt' : 'Thêm hàng loạt'}
            </button>
            <button
              type="button"
              onClick={handleOpenComposer}
              className="inline-flex items-center gap-1.5 rounded-xl bg-blue-600 px-4 py-2.5 text-xs font-bold text-white hover:bg-blue-700"
            >
              <Plus className="h-4 w-4" />
              {composerOpen ? 'Đóng khung soạn câu' : 'Thêm câu hỏi mới'}
            </button>
          </div>
        </div>

        {/* CASCADING FILTER BOX */}
        <div className="mt-5 space-y-4 rounded-xl border border-slate-200/80 bg-slate-50/70 p-4 dark:border-slate-800 dark:bg-slate-900/50">
          {/* KHỐI LỚP */}
          <div>
            <div className="flex items-center gap-2">
              <GraduationCap className="h-4 w-4 text-indigo-600 dark:text-indigo-400" />
              <p className="text-xs font-extrabold uppercase tracking-wider text-slate-700 dark:text-slate-200">
                Khối lớp
              </p>
            </div>
            <div className="mt-2.5 flex flex-wrap gap-2" role="group" aria-label="Lọc theo Khối lớp">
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
                const count = gradeCounts[grade] || 0;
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
                    {grade} <span className="font-mono-num opacity-80">({count})</span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* 1. CHỦ ĐỀ */}
          <div className="border-t border-slate-200/70 pt-3.5 dark:border-slate-800">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-2.5">
                <div className="flex items-center gap-2">
                  <Tag className="h-4 w-4 text-blue-600 dark:text-blue-400" />
                  <p className="text-xs font-extrabold uppercase tracking-wider text-slate-700 dark:text-slate-200">
                    1. Chủ đề{gradeFilter !== 'all' ? ` · ${gradeFilter}` : ''}
                  </p>
                </div>
                {visibleTopics.length > 0 && (
                  <div className="flex flex-wrap items-center gap-1.5">
                    <button
                      type="button"
                      onClick={handleToggleAllCheckedTopics}
                      className="rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-bold text-slate-600 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300 dark:hover:bg-slate-800"
                    >
                      {allTopicsChecked ? 'Bỏ tích tất cả' : 'Tích tất cả chủ đề'}
                    </button>
                    <button
                      type="button"
                      disabled={checkedTopicNames.length === 0}
                      onClick={() =>
                        setConfirmModal({
                          kind: 'delete-selected-topics',
                          topics: checkedTopicNames,
                          affectedQuestions: checkedTopicsAffectedQuestions,
                          gradeScope: gradeFilter,
                        })
                      }
                      className="inline-flex items-center gap-1 rounded-lg bg-rose-600 px-2.5 py-1 text-[11px] font-bold text-white transition hover:bg-rose-700 disabled:cursor-not-allowed disabled:bg-slate-200 disabled:text-slate-400 dark:disabled:bg-slate-800 dark:disabled:text-slate-500"
                    >
                      <Trash2 className="h-3 w-3" />
                      Xoá chủ đề đã chọn ({checkedTopicNames.length})
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        setConfirmModal({
                          kind: 'delete-all-topics',
                          totalTopics: visibleTopics.length,
                          totalQuestions:
                            gradeFilter === 'all'
                              ? state.questionBank.length
                              : afterGradeSlice.length,
                          gradeScope: gradeFilter,
                        })
                      }
                      className="inline-flex items-center gap-1 rounded-lg border border-rose-300 bg-rose-50 px-2.5 py-1 text-[11px] font-bold text-rose-700 hover:bg-rose-100 dark:border-rose-800 dark:bg-rose-950/50 dark:text-rose-300 dark:hover:bg-rose-950/80"
                    >
                      <Trash2 className="h-3 w-3" />
                      {gradeFilter === 'all'
                        ? 'Xoá toàn bộ chủ đề'
                        : `Xoá toàn bộ chủ đề ${gradeFilter}`}
                    </button>
                  </div>
                )}
              </div>
              <form onSubmit={handleCreateTopic} className="flex w-full max-w-md items-center gap-2">
                {gradeFilter === 'all' && (
                  <select
                    aria-label="Gắn Khối lớp cho chủ đề mới"
                    value={newTopicGrade}
                    onChange={(e) => setNewTopicGrade(e.target.value as GradeLevel)}
                    className="shrink-0 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-bold text-indigo-700 dark:border-slate-700 dark:bg-slate-900 dark:text-indigo-300"
                  >
                    {GRADE_LEVELS.map((grade) => (
                      <option key={grade} value={grade}>
                        {grade}
                      </option>
                    ))}
                  </select>
                )}
                <input
                  type="text"
                  aria-label="Tên chủ đề hoặc cửa mới"
                  value={newTopicInput}
                  onChange={(e) => setNewTopicInput(e.target.value)}
                  placeholder={
                    gradeFilter === 'all'
                      ? 'Thêm chủ đề / cửa mới (vd: Unit 3)'
                      : `Thêm chủ đề cho ${gradeFilter} (vd: Unit 3)`
                  }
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

            <div className="mt-2.5 flex flex-wrap gap-2" role="group" aria-label="Lọc theo Chủ đề">
              <button
                type="button"
                onClick={() => setTopicFilter('all')}
                className={`rounded-xl border px-3 py-1.5 text-xs font-bold transition ${
                  topicFilter === 'all'
                    ? 'border-blue-600 bg-blue-600 text-white'
                    : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300'
                }`}
              >
                {gradeFilter === 'all'
                  ? `Tất cả chủ đề (${afterGradeSlice.length})`
                  : `Tất cả chủ đề ${gradeFilter} (${afterGradeSlice.length})`}
              </button>
              {visibleTopics.map((t) => {
                const count = topicCounts.get(foldVietnamese(t)) || 0;
                const active = foldVietnamese(topicFilter) === foldVietnamese(t);
                const checked = checkedTopicKeys.has(foldVietnamese(t));
                const displayLabel = getTopicDisplayLabel(t);
                return (
                  <div
                    key={t}
                    className={`inline-flex items-center overflow-hidden rounded-xl border transition ${
                      checked
                        ? 'border-rose-400 bg-rose-50 text-rose-800 dark:border-rose-600 dark:bg-rose-950/60 dark:text-rose-200'
                        : active
                          ? 'border-blue-600 bg-blue-600 text-white'
                          : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300'
                    }`}
                  >
                    <label
                      className="flex cursor-pointer items-center py-1.5 pr-1 pl-2.5"
                      title={`Tích chọn chủ đề "${displayLabel}" để xoá`}
                    >
                      <input
                        type="checkbox"
                        aria-label={`Tích chọn chủ đề ${displayLabel}`}
                        checked={checked}
                        onChange={() => handleToggleCheckedTopic(t)}
                        className="h-3.5 w-3.5 cursor-pointer rounded border-slate-300 accent-rose-600"
                      />
                    </label>
                    <button
                      type="button"
                      onClick={() => {
                        setTopicFilter(t);
                        setTopic(t);
                      }}
                      className="py-1.5 pr-3 pl-1 text-xs font-bold"
                    >
                      {displayLabel} <span className="font-mono-num opacity-80">({count})</span>
                    </button>
                  </div>
                );
              })}
            </div>
            {visibleTopics.length === 0 && (
              <p className="mt-2.5 text-xs text-slate-500 dark:text-slate-400">
                {gradeFilter === 'all' ? (
                  <>
                    Hiện chưa có chủ đề nào. Nhập tên chủ đề mới ở ô phía trên rồi bấm{' '}
                    <strong>Thêm chủ đề</strong> để bắt đầu.
                  </>
                ) : (
                  <>
                    Chưa có chủ đề nào được gắn tag <strong>{gradeFilter}</strong>. Nhập tên chủ đề
                    mới ở ô phía trên rồi bấm <strong>Thêm chủ đề</strong> hoặc thêm câu hỏi thuộc{' '}
                    <strong>{gradeFilter}</strong>.
                  </>
                )}
              </p>
            )}
          </div>

          {/* 2. LOẠI CÂU HỎI */}
          <div className="border-t border-slate-200/70 pt-3.5 dark:border-slate-800">
            <div className="flex items-center gap-2">
              <Layers className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
              <p className="text-xs font-extrabold uppercase tracking-wider text-slate-700 dark:text-slate-200">
                2. Loại câu hỏi
              </p>
            </div>
            <div className="mt-2.5 flex flex-wrap gap-2" role="group" aria-label="Lọc theo Loại câu hỏi">
              <button
                type="button"
                onClick={() => setCategoryFilter('all')}
                className={`rounded-xl border px-3 py-1.5 text-xs font-bold transition ${
                  categoryFilter === 'all'
                    ? 'border-emerald-600 bg-emerald-600 text-white'
                    : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300'
                }`}
              >
                Tất cả loại ({afterTopicSlice.length})
              </button>
              {QUESTION_CATEGORY_TAGS.map((cat) => {
                const count = categoryCounts[cat] || 0;
                const active = categoryFilter === cat;
                return (
                  <button
                    key={cat}
                    type="button"
                    onClick={() => setCategoryFilter(cat)}
                    className={`rounded-xl border px-3 py-1.5 text-xs font-bold transition ${
                      active
                        ? 'border-emerald-600 bg-emerald-600 text-white'
                        : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300'
                    }`}
                  >
                    {cat} <span className="font-mono-num opacity-80">({count})</span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* 3. MỨC ĐỘ */}
          <div className="border-t border-slate-200/70 pt-3.5 dark:border-slate-800">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-xs font-extrabold uppercase tracking-wider text-slate-700 dark:text-slate-200">
                3. Mức độ
              </p>
              {hasActiveFilters && (
                <button
                  type="button"
                  onClick={handleResetFilters}
                  className="inline-flex items-center gap-1 text-xs font-bold text-slate-500 hover:text-blue-600 dark:text-slate-400 dark:hover:text-blue-400"
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                  Xóa bộ lọc
                </button>
              )}
            </div>
            <div className="mt-2.5 flex flex-wrap gap-2" role="group" aria-label="Lọc theo Mức độ">
              <button
                type="button"
                onClick={() => setLevelFilter('all')}
                className={`rounded-xl border px-3 py-1.5 text-xs font-bold transition ${
                  levelFilter === 'all'
                    ? 'border-amber-600 bg-amber-600 text-white'
                    : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300'
                }`}
              >
                Tất cả mức độ ({afterCategorySlice.length})
              </button>
              {LEVELS_ORDER.map((lvl) => {
                const count = levelStepCounts[lvl] || 0;
                const active = levelFilter === lvl;
                return (
                  <button
                    key={lvl}
                    type="button"
                    onClick={() => setLevelFilter(lvl)}
                    className={`rounded-xl border px-3 py-1.5 text-xs font-bold transition ${
                      active
                        ? 'border-amber-600 bg-amber-600 text-white'
                        : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300'
                    }`}
                  >
                    {LEVEL_LABELS[lvl]} <span className="font-mono-num opacity-80">({count})</span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Active Filter Breadcrumb */}
          {hasActiveFilters && (
            <div className="flex flex-wrap items-center gap-2 border-t border-slate-200/70 pt-3 text-xs dark:border-slate-800">
              <span className="font-semibold text-slate-500 dark:text-slate-400">Đang lọc:</span>
              {gradeFilter !== 'all' && (
                <span className="rounded-lg bg-indigo-100 px-2.5 py-0.5 font-bold text-indigo-800 dark:bg-indigo-950 dark:text-indigo-300">
                  {gradeFilter}
                </span>
              )}
              {topicFilter !== 'all' && (
                <>
                  {gradeFilter !== 'all' && <span className="text-slate-400">→</span>}
                  <span className="rounded-lg bg-blue-100 px-2.5 py-0.5 font-bold text-blue-800 dark:bg-blue-950 dark:text-blue-300">
                    {getTopicDisplayLabel(topicFilter)}
                  </span>
                </>
              )}
              {categoryFilter !== 'all' && (
                <>
                  {(gradeFilter !== 'all' || topicFilter !== 'all') && (
                    <span className="text-slate-400">→</span>
                  )}
                  <span className="rounded-lg bg-emerald-100 px-2.5 py-0.5 font-bold text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300">
                    {categoryFilter}
                  </span>
                </>
              )}
              {levelFilter !== 'all' && (
                <>
                  {(gradeFilter !== 'all' || topicFilter !== 'all' || categoryFilter !== 'all') && (
                    <span className="text-slate-400">→</span>
                  )}
                  <span className="rounded-lg bg-amber-100 px-2.5 py-0.5 font-bold text-amber-800 dark:bg-amber-950 dark:text-amber-300">
                    {LEVEL_LABELS[levelFilter as CognitiveLevel]}
                  </span>
                </>
              )}
              <span className="font-mono-num font-bold text-slate-700 dark:text-slate-200">
                · {filtered.length} câu phù hợp
              </span>
            </div>
          )}

          {topicNotice && (
            <p className="inline-flex items-center gap-1.5 text-xs font-bold text-emerald-700 dark:text-emerald-400">
              <CheckCircle2 className="h-3.5 w-3.5" />
              {topicNotice}
            </p>
          )}
        </div>

        {/* Cognitive Distribution Bar + Search / Type Filter */}
        <div className="mt-5 grid grid-cols-1 gap-3 md:grid-cols-12">
          <div className="relative md:col-span-6">
            <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Tìm nội dung câu hỏi, chủ đề hoặc giải thích..."
              className="w-full rounded-xl border border-slate-200 bg-slate-50 py-2 pr-3 pl-9 text-sm text-slate-900 focus:border-blue-500 focus:bg-white focus:outline-hidden dark:border-slate-700 dark:bg-slate-900 dark:text-white"
            />
          </div>
          <div className="md:col-span-3">
            <select
              aria-label="Lọc hình thức câu hỏi"
              value={typeFilter}
              onChange={(e) => setTypeFilter(e.target.value)}
              className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-sm font-medium text-slate-800 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
            >
              <option value="all">Tất cả hình thức</option>
              <option value="mcq">Trắc nghiệm ABCD</option>
              <option value="tf4">Đúng/Sai 4 ý (GD&ĐT)</option>
            </select>
          </div>
          <div className="flex flex-col justify-center md:col-span-3">
            <div className="flex h-2 overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
              <div
                className="bg-emerald-500"
                style={{ width: `${(levelStepCounts.nb / totalAfterCategory) * 100}%` }}
              />
              <div
                className="bg-blue-500"
                style={{ width: `${(levelStepCounts.th / totalAfterCategory) * 100}%` }}
              />
              <div
                className="bg-amber-500"
                style={{ width: `${(levelStepCounts.vd / totalAfterCategory) * 100}%` }}
              />
              <div
                className="bg-rose-500"
                style={{ width: `${(levelStepCounts.vdc / totalAfterCategory) * 100}%` }}
              />
            </div>
            <p className="mt-1 text-[11px] font-semibold text-slate-500 dark:text-slate-400">
              NB {levelStepCounts.nb} · TH {levelStepCounts.th} · VD {levelStepCounts.vd} · VDC{' '}
              {levelStepCounts.vdc}
            </p>
          </div>
        </div>

        {/* Batch Classification Update Bar */}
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
                aria-label="Cập nhật Khối lớp hàng loạt"
                value={batchTargetGrade}
                onChange={(e) => setBatchTargetGrade(e.target.value)}
                className="rounded-xl border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs font-semibold text-slate-800 dark:border-slate-700 dark:bg-slate-900 dark:text-white"
              >
                <option value="">Giữ nguyên Khối lớp</option>
                {GRADE_LEVELS.map((grade) => (
                  <option key={grade} value={grade}>
                    {grade}
                  </option>
                ))}
              </select>
              <select
                aria-label="Cập nhật Chủ đề hàng loạt"
                value={batchTargetTopic}
                onChange={(e) => setBatchTargetTopic(e.target.value)}
                className="rounded-xl border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs font-semibold text-slate-800 dark:border-slate-700 dark:bg-slate-900 dark:text-white"
              >
                <option value="">Giữ nguyên Chủ đề</option>
                {availableTopics.map((t) => (
                  <option key={t} value={t}>
                    {getTopicDisplayLabel(t)}
                  </option>
                ))}
              </select>
              <select
                aria-label="Cập nhật Loại câu hỏi hàng loạt"
                value={batchTargetCategory}
                onChange={(e) => setBatchTargetCategory(e.target.value)}
                className="rounded-xl border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs font-semibold text-slate-800 dark:border-slate-700 dark:bg-slate-900 dark:text-white"
              >
                <option value="">Giữ nguyên Loại câu</option>
                {QUESTION_CATEGORY_TAGS.map((cat) => (
                  <option key={cat} value={cat}>
                    {cat}
                  </option>
                ))}
              </select>
              <select
                aria-label="Cập nhật Mức độ hàng loạt"
                value={batchTargetLevel}
                onChange={(e) => setBatchTargetLevel(e.target.value)}
                className="rounded-xl border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs font-semibold text-slate-800 dark:border-slate-700 dark:bg-slate-900 dark:text-white"
              >
                <option value="">Giữ nguyên Mức độ</option>
                {LEVELS_ORDER.map((lvl) => (
                  <option key={lvl} value={lvl}>
                    {LEVEL_LABELS[lvl]}
                  </option>
                ))}
              </select>
              <button
                type="button"
                disabled={
                  visibleSelectedIds.length === 0 ||
                  (!batchTargetGrade &&
                    !batchTargetTopic &&
                    !batchTargetCategory &&
                    !batchTargetLevel)
                }
                onClick={handleBatchUpdate}
                className="rounded-xl bg-blue-600 px-3.5 py-1.5 text-xs font-bold text-white transition hover:bg-blue-700 disabled:cursor-not-allowed disabled:bg-slate-100 disabled:text-slate-400 dark:disabled:bg-slate-800 dark:disabled:text-slate-500"
              >
                Cập nhật ({visibleSelectedIds.length})
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Bulk Question Import Panel (Paste Text / Excel) */}
      {bulkOpen && (
        <BulkQuestionImportPanel
          availableTopics={availableTopics}
          existingBank={state.questionBank}
          initialGrade={(gradeFilter !== 'all' ? gradeFilter : 'Khối 10') as GradeLevel}
          initialTopic={topicFilter !== 'all' ? topicFilter : availableTopics[0] || 'Grammar & Tenses'}
          initialCategory={(categoryFilter !== 'all' ? categoryFilter : 'Từ vựng') as QuestionCategoryTag}
          initialLevel={(levelFilter !== 'all' ? levelFilter : 'nb') as CognitiveLevel}
          onImportQuestions={handleBulkImportComplete}
          onClose={() => setBulkOpen(false)}
        />
      )}

      {/* Inline Add Question Composer */}
      {composerOpen && (
        <form
          onSubmit={handleAdd}
          className="rounded-2xl border border-blue-200 bg-white p-6 dark:border-blue-900/60 dark:bg-[#161B22]"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-base font-extrabold text-slate-900 dark:text-white">
                Soạn câu hỏi mới & Phân loại
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Chọn Khối lớp, 1. Chủ đề, 2. Loại câu hỏi và 3. Mức độ để lọc chính xác và đồng bộ sang Ma trận đề thi.
              </p>
            </div>
          </div>

          <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-5">
            {/* Khối lớp */}
            <div>
              <label
                htmlFor="composer-grade"
                className="block text-xs font-bold text-indigo-700 dark:text-indigo-400"
              >
                Khối lớp *
              </label>
              <select
                id="composer-grade"
                value={gradeLevel}
                onChange={(e) => setGradeLevel(e.target.value as GradeLevel)}
                className="mt-1 w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-sm font-semibold text-slate-800 dark:border-slate-700 dark:bg-slate-900 dark:text-white"
              >
                {GRADE_LEVELS.map((grade) => (
                  <option key={grade} value={grade}>
                    {grade}
                  </option>
                ))}
              </select>
            </div>

            {/* 1. Chủ đề */}
            <div>
              <label
                htmlFor="composer-topic"
                className="block text-xs font-bold text-blue-700 dark:text-blue-400"
              >
                1. Chủ đề *
              </label>
              <select
                id="composer-topic"
                value={topic}
                onChange={(e) => setTopic(e.target.value)}
                className="mt-1 w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-sm font-semibold text-slate-800 dark:border-slate-700 dark:bg-slate-900 dark:text-white"
              >
                {availableTopics.map((t) => (
                  <option key={t} value={t}>
                    {getTopicDisplayLabel(t)}
                  </option>
                ))}
              </select>
            </div>

            {/* 2. Loại câu hỏi */}
            <div>
              <label
                htmlFor="composer-category"
                className="block text-xs font-bold text-emerald-700 dark:text-emerald-400"
              >
                2. Loại câu hỏi *
              </label>
              <select
                id="composer-category"
                value={categoryTag}
                onChange={(e) => setCategoryTag(e.target.value as QuestionCategoryTag)}
                className="mt-1 w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-sm font-semibold text-slate-800 dark:border-slate-700 dark:bg-slate-900 dark:text-white"
              >
                {QUESTION_CATEGORY_TAGS.map((cat) => (
                  <option key={cat} value={cat}>
                    {cat}
                  </option>
                ))}
              </select>
            </div>

            {/* 3. Mức độ */}
            <div>
              <label
                htmlFor="composer-level"
                className="block text-xs font-bold text-amber-700 dark:text-amber-400"
              >
                3. Mức độ *
              </label>
              <select
                id="composer-level"
                value={level}
                onChange={(e) => setLevel(e.target.value as CognitiveLevel)}
                className="mt-1 w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-sm font-semibold text-slate-800 dark:border-slate-700 dark:bg-slate-900 dark:text-white"
              >
                <option value="nb">Nhận biết</option>
                <option value="th">Thông hiểu</option>
                <option value="vd">Vận dụng</option>
                <option value="vdc">Vận dụng cao</option>
              </select>
            </div>

            {/* Format: MCQ vs TF4 */}
            <div>
              <label
                htmlFor="composer-type"
                className="block text-xs font-bold text-slate-600 dark:text-slate-300"
              >
                Hình thức câu hỏi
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

          <div className="mt-3">
            <label
              htmlFor="composer-custom-topic"
              className="block text-xs font-semibold text-slate-500 dark:text-slate-400"
            >
              Hoặc nhập tên chủ đề mới nếu chưa có trong danh sách (để trống nếu dùng lựa chọn ở trên):
            </label>
            <input
              id="composer-custom-topic"
              type="text"
              value={customTopicDraft}
              onChange={(e) => setCustomTopicDraft(e.target.value)}
              placeholder="vd: Unit 3"
              className="mt-1 w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2 text-sm text-slate-900 focus:border-blue-500 focus:bg-white focus:outline-hidden sm:max-w-sm dark:border-slate-700 dark:bg-slate-900 dark:text-white"
            />
          </div>

          {categoryTag === 'Đoạn văn' ? (
            <div className="mt-4 space-y-3">
              {/* Khung 1: Nội dung đoạn văn */}
              <div className="rounded-xl border border-amber-200 border-l-4 border-l-amber-500 bg-amber-50/45 p-3.5 dark:border-amber-900/60 dark:border-l-amber-400 dark:bg-amber-950/20">
                <label
                  htmlFor="composer-passage"
                  className="flex items-center gap-1.5 text-xs font-extrabold uppercase tracking-wider text-amber-800 dark:text-amber-300"
                >
                  <BookOpen className="h-3.5 w-3.5" />
                  Khung 1 · Nội dung đoạn văn (Bài đọc) *
                </label>
                <p className="mt-0.5 text-[11px] text-amber-900/80 dark:text-amber-200/80">
                  Nhập toàn bộ đoạn văn tiếng Anh vào khung này để hiển thị tách biệt cho học sinh dễ đọc.
                </p>
                <textarea
                  id="composer-passage"
                  rows={4}
                  required
                  value={passage}
                  onChange={(e) => setPassage(e.target.value)}
                  placeholder="Nhập nội dung đoạn văn tiếng Anh (có thể nhiều dòng)..."
                  className="mt-2 w-full rounded-xl border border-amber-200/90 bg-white px-3.5 py-2.5 text-sm leading-relaxed text-slate-900 focus:border-amber-500 focus:outline-hidden dark:border-amber-900/70 dark:bg-slate-900 dark:text-white"
                />
              </div>

              {/* Khung 2: Câu hỏi / Yêu cầu */}
              <div className="rounded-xl border border-blue-200 border-l-4 border-l-blue-600 bg-blue-50/40 p-3.5 dark:border-blue-900/60 dark:border-l-blue-400 dark:bg-blue-950/20">
                <label
                  htmlFor="composer-prompt"
                  className="flex items-center gap-1.5 text-xs font-extrabold uppercase tracking-wider text-blue-700 dark:text-blue-300"
                >
                  <HelpCircle className="h-3.5 w-3.5" />
                  Khung 2 · Câu hỏi / Yêu cầu riêng biệt *
                </label>
                <p className="mt-0.5 text-[11px] text-blue-900/80 dark:text-blue-200/80">
                  Nhập riêng câu hỏi hoặc yêu cầu làm bài dựa trên đoạn văn ở trên.
                </p>
                <textarea
                  id="composer-prompt"
                  rows={2}
                  required
                  value={prompt}
                  onChange={(e) => setPrompt(e.target.value)}
                  placeholder="vd: According to the passage, what is the main benefit of...?"
                  className="mt-2 w-full rounded-xl border border-blue-200/90 bg-white px-3.5 py-2.5 text-sm font-semibold text-slate-900 focus:border-blue-500 focus:outline-hidden dark:border-blue-900/70 dark:bg-slate-900 dark:text-white"
                />
              </div>
            </div>
          ) : (
            <textarea
              id="composer-prompt"
              rows={2}
              required
              value={prompt}
              onChange={(e) => setPrompt(e.target.value)}
              placeholder="Nhập đề bài tiếng Anh..."
              className="mt-3 w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-sm text-slate-900 focus:border-blue-500 focus:bg-white focus:outline-hidden dark:border-slate-700 dark:bg-slate-900 dark:text-white"
            />
          )}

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
          Chưa có câu hỏi nào khớp với bộ lọc đang chọn. Bấm <strong>Thêm câu hỏi mới</strong> hoặc bấm{' '}
          <button
            type="button"
            onClick={handleResetFilters}
            className="font-bold text-blue-600 hover:underline dark:text-blue-400"
          >
            Xóa bộ lọc
          </button>
          .
        </div>
      ) : (
        <div className="space-y-3">
          {filtered.map((q) => {
            const checked = selectedIds.has(q.id);
            const resolvedGrade = inferQuestionGradeLevel(q);
            const resolvedCategory = inferQuestionCategoryTag(q);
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
                  <div className="flex min-w-0 flex-1 items-start gap-3">
                    <input
                      type="checkbox"
                      aria-label={`Chọn câu hỏi ${q.id}`}
                      checked={checked}
                      onChange={() => handleToggleSelect(q.id)}
                      className="mt-1 h-4 w-4 shrink-0 rounded border-slate-300 accent-blue-600"
                    />
                    <div className="min-w-0 flex-1 space-y-2.5">
                      {/* Editable Classification Row */}
                      <div className="flex flex-wrap items-center gap-2 text-xs font-semibold text-slate-500 dark:text-slate-400">
                        <select
                          aria-label={`Khối lớp câu hỏi ${q.id}`}
                          value={resolvedGrade}
                          onChange={(e) =>
                            onUpdateQuestionTags([q.id], {
                              gradeLevel: e.target.value as GradeLevel,
                            })
                          }
                          className="rounded-lg border border-indigo-200 bg-indigo-50/70 px-2 py-0.5 text-xs font-bold text-indigo-700 dark:border-indigo-900 dark:bg-indigo-950/60 dark:text-indigo-300"
                        >
                          {GRADE_LEVELS.map((grade) => (
                            <option key={grade} value={grade}>
                              {grade}
                            </option>
                          ))}
                        </select>
                        <select
                          aria-label={`Chủ đề câu hỏi ${q.id}`}
                          value={q.topic}
                          onChange={(e) => onUpdateQuestionTags([q.id], { topic: e.target.value })}
                          className="rounded-lg border border-blue-200 bg-blue-50/70 px-2 py-0.5 text-xs font-bold text-blue-700 dark:border-blue-900 dark:bg-blue-950/60 dark:text-blue-300"
                        >
                          {availableTopics.map((t) => (
                            <option key={t} value={t}>
                              {getTopicDisplayLabel(t)}
                            </option>
                          ))}
                        </select>
                        <select
                          aria-label={`Loại câu hỏi ${q.id}`}
                          value={resolvedCategory}
                          onChange={(e) =>
                            onUpdateQuestionTags([q.id], {
                              categoryTag: e.target.value as QuestionCategoryTag,
                            })
                          }
                          className="rounded-lg border border-emerald-200 bg-emerald-50/70 px-2 py-0.5 text-xs font-bold text-emerald-700 dark:border-emerald-900 dark:bg-emerald-950/60 dark:text-emerald-300"
                        >
                          {QUESTION_CATEGORY_TAGS.map((cat) => (
                            <option key={cat} value={cat}>
                              {cat}
                            </option>
                          ))}
                        </select>
                        <select
                          aria-label={`Mức độ câu hỏi ${q.id}`}
                          value={q.level}
                          onChange={(e) =>
                            onUpdateQuestionTags([q.id], {
                              level: e.target.value as CognitiveLevel,
                            })
                          }
                          className="rounded-lg border border-amber-200 bg-amber-50/70 px-2 py-0.5 text-xs font-bold text-amber-800 dark:border-amber-900 dark:bg-amber-950/60 dark:text-amber-300"
                        >
                          {LEVELS_ORDER.map((lvl) => (
                            <option key={lvl} value={lvl}>
                              {LEVEL_LABELS[lvl]}
                            </option>
                          ))}
                        </select>
                        <span>· {q.type === 'tf4' ? 'Đúng/Sai 4 ý' : 'Trắc nghiệm ABCD'}</span>
                        {q.code ? <span>· Mã {q.code}</span> : null}
                      </div>
                      <QuestionContentBlock question={q} />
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

      {/* Confirmation Dialog for Destructive Topic / Question Deletions */}
      {confirmModal && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-xs"
          role="dialog"
          aria-modal="true"
          aria-labelledby="bank-delete-dialog-title"
        >
          <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-6 shadow-2xl dark:border-slate-700 dark:bg-[#161B22]">
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-start gap-3">
                <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-rose-100 text-rose-600 dark:bg-rose-950/80 dark:text-rose-400">
                  <AlertTriangle className="h-5 w-5" />
                </div>
                <div>
                  <h2
                    id="bank-delete-dialog-title"
                    className="text-base font-extrabold text-slate-900 dark:text-white"
                  >
                    {confirmModal.kind === 'delete-selected-topics'
                      ? `Xoá ${confirmModal.topics.length} chủ đề đã chọn${confirmModal.gradeScope !== 'all' ? ` (${confirmModal.gradeScope})` : ''}?`
                      : confirmModal.kind === 'delete-all-topics'
                        ? confirmModal.gradeScope === 'all'
                          ? 'Xoá toàn bộ các chủ đề hiện có?'
                          : `Xoá toàn bộ chủ đề thuộc ${confirmModal.gradeScope}?`
                        : `Xoá câu hỏi trong chủ đề "${getTopicDisplayLabel(confirmModal.topic)}"?`}
                  </h2>
                  <p className="mt-1.5 text-xs leading-relaxed text-slate-600 dark:text-slate-300">
                    {confirmModal.kind === 'delete-selected-topics' ? (
                      <>
                        Thao tác này sẽ xoá vĩnh viễn{' '}
                        <strong>{confirmModal.topics.length} chủ đề</strong> đã tích chọn
                        {confirmModal.gradeScope !== 'all' ? (
                          <>
                            {' '}
                            khỏi <strong>{confirmModal.gradeScope}</strong>
                          </>
                        ) : null}{' '}
                        cùng <strong>{confirmModal.affectedQuestions} câu hỏi</strong> tương ứng.
                      </>
                    ) : confirmModal.kind === 'delete-all-topics' ? (
                      <>
                        Thao tác này sẽ xoá toàn bộ{' '}
                        <strong>{confirmModal.totalTopics} chủ đề</strong> và{' '}
                        <strong>{confirmModal.totalQuestions} câu hỏi</strong>
                        {confirmModal.gradeScope !== 'all' ? (
                          <>
                            {' '}
                            thuộc <strong>{confirmModal.gradeScope}</strong>
                          </>
                        ) : (
                          ' hiện có trong Ngân hàng câu hỏi'
                        )}
                        . Bộ từ vựng ở tab Quản trị từ vựng vẫn được giữ nguyên.
                      </>
                    ) : (
                      <>
                        Toàn bộ câu hỏi thuộc chủ đề{' '}
                        <strong>{getTopicDisplayLabel(confirmModal.topic)}</strong> sẽ bị xoá, còn
                        tên chủ đề vẫn được giữ lại để bạn thêm câu hỏi mới.
                      </>
                    )}
                  </p>
                </div>
              </div>
              <button
                type="button"
                aria-label="Đóng hộp thoại xác nhận"
                onClick={() => setConfirmModal(null)}
                className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-600 dark:hover:bg-slate-800 dark:hover:text-slate-200"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {confirmModal.kind === 'delete-selected-topics' && (
              <div className="mt-4 max-h-36 overflow-y-auto rounded-xl border border-slate-200 bg-slate-50 p-3 dark:border-slate-800 dark:bg-slate-900/70">
                <p className="text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                  Danh sách chủ đề sẽ xoá
                </p>
                <div className="mt-2 flex flex-wrap gap-1.5">
                  {confirmModal.topics.map((t) => (
                    <span
                      key={t}
                      className="rounded-lg border border-rose-200 bg-white px-2 py-0.5 text-xs font-bold text-rose-700 dark:border-rose-900 dark:bg-rose-950/50 dark:text-rose-300"
                    >
                      {getTopicDisplayLabel(t)}
                    </span>
                  ))}
                </div>
              </div>
            )}

            <div className="mt-5 flex flex-wrap justify-end gap-2">
              <button
                type="button"
                onClick={() => setConfirmModal(null)}
                className="rounded-xl border border-slate-200 px-4 py-2 text-xs font-bold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
              >
                Hủy
              </button>
              {confirmModal.kind === 'delete-selected-topics' && (
                <button
                  type="button"
                  onClick={handleConfirmDeleteSelectedTopics}
                  className="rounded-xl bg-rose-600 px-4 py-2 text-xs font-bold text-white hover:bg-rose-700"
                >
                  Xác nhận xoá {confirmModal.topics.length} chủ đề
                </button>
              )}
              {confirmModal.kind === 'delete-all-topics' && (
                <button
                  type="button"
                  onClick={handleConfirmDeleteAllTopics}
                  className="rounded-xl bg-rose-600 px-4 py-2 text-xs font-bold text-white hover:bg-rose-700"
                >
                  Xác nhận xoá toàn bộ
                </button>
              )}
              {confirmModal.kind === 'clear-topic-questions' &&
                confirmModal.gradeFilter !== 'all' &&
                confirmModal.totalQuestionsInTopic > confirmModal.scopedQuestions ? (
                <>
                  {confirmModal.scopedQuestions > 0 && (
                    <button
                      type="button"
                      onClick={() => handleConfirmClearTopicQuestions(confirmModal.gradeFilter)}
                      className="rounded-xl border border-rose-300 bg-rose-50 px-3.5 py-2 text-xs font-bold text-rose-700 hover:bg-rose-100 dark:border-rose-800 dark:bg-rose-950/60 dark:text-rose-300"
                    >
                      Chỉ xoá {confirmModal.scopedQuestions} câu ({confirmModal.gradeFilter})
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => handleConfirmClearTopicQuestions('all')}
                    className="rounded-xl bg-rose-600 px-4 py-2 text-xs font-bold text-white hover:bg-rose-700"
                  >
                    Xoá toàn bộ {confirmModal.totalQuestionsInTopic} câu của chủ đề
                  </button>
                </>
              ) : confirmModal.kind === 'clear-topic-questions' ? (
                <button
                  type="button"
                  onClick={() => handleConfirmClearTopicQuestions('all')}
                  className="rounded-xl bg-rose-600 px-4 py-2 text-xs font-bold text-white hover:bg-rose-700"
                >
                  Xác nhận xoá {confirmModal.totalQuestionsInTopic} câu hỏi
                </button>
              ) : null}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
