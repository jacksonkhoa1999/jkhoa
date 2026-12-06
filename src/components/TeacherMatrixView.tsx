import { useEffect, useMemo, useState } from 'react';
import { AlertTriangle, CheckCircle2, Filter, Plus, Send, Shuffle, Trash2 } from 'lucide-react';
import type {
  AppState,
  Assignment,
  AssignmentMode,
  CognitiveLevel,
  ExamMatrixRow,
  GeneratedExamQuestion,
  QuestionType,
} from '../types';
import {
  evaluateMatrixCapacity,
  foldVietnamese,
  formatCorrectAnswer,
  generateExamFromMatrix,
  getAvailableTopics,
  getTopicDisplayLabel,
  LEVEL_LABELS,
  type MatrixShortageDetail,
} from '../lib/engine';
import { sfx } from '../lib/audio';

interface TeacherMatrixViewProps {
  state: AppState;
  presetTopic: string | null;
  onClearPreset: () => void;
  onPublishAssignment: (asg: Assignment) => void;
}

export function TeacherMatrixView({
  state,
  presetTopic,
  onClearPreset,
  onPublishAssignment,
}: TeacherMatrixViewProps) {
  const availableTopics = useMemo(
    () => getAvailableTopics(state.questionBank, state.questionTopics),
    [state.questionBank, state.questionTopics],
  );

  const topicQuestionCounts = useMemo(() => {
    const map = new Map<string, number>();
    for (const q of state.questionBank) {
      map.set(foldVietnamese(q.topic), (map.get(foldVietnamese(q.topic)) || 0) + 1);
    }
    return map;
  }, [state.questionBank]);

  const [title, setTitle] = useState('Đề kiểm tra tổng hợp từ Ma trận thông minh');
  const [classId, setClassId] = useState(state.classes[0]?.id || 'cls-10a1');
  const [mode, setMode] = useState<AssignmentMode>('exam');
  const [duration, setDuration] = useState(15);

  // Strict source topic lock ('all' = each row picks its own strict topic; specific topic = entire exam pulls ONLY from that topic)
  const [sourceTopicFilter, setSourceTopicFilter] = useState<string>('all');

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

    setSourceTopicFilter(presetTopic);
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

  const handleSelectSourceTopic = (nextTopic: string) => {
    setSourceTopicFilter(nextTopic);
    setPreview(null);
    setShortages([]);
    setPublishedNotice('');
    if (nextTopic !== 'all') {
      const displayLabel = getTopicDisplayLabel(nextTopic);
      setTitle(`Đề kiểm tra chủ đề: ${displayLabel}`);
      setRows((prev) => prev.map((r) => ({ ...r, topic: nextTopic })));
    }
  };

  const capacity = useMemo(
    () => evaluateMatrixCapacity(state.questionBank, rows, 1, sourceTopicFilter),
    [state.questionBank, rows, sourceTopicFilter],
  );

  const handleUpdateRow = (id: string, patch: Partial<ExamMatrixRow>) => {
    setRows((prev) => prev.map((r) => (r.id === id ? { ...r, ...patch } : r)));
  };

  const handleAddRow = () => {
    const defaultTopic =
      sourceTopicFilter !== 'all'
        ? sourceTopicFilter
        : availableTopics[rows.length % availableTopics.length] || 'Grammar & Tenses';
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
  };

  const handleGenerate = () => {
    sfx.pop();
    const res = generateExamFromMatrix(state.questionBank, rows, Math.random, {
      filterTopic: sourceTopicFilter,
    });
    setPreview(res.questions);
    setShortages(res.shortages);
    setPublishedNotice('');
  };

  const handlePublish = () => {
    const generatedRes =
      preview !== null
        ? { questions: preview, shortages }
        : generateExamFromMatrix(state.questionBank, rows, Math.random, {
            filterTopic: sourceTopicFilter,
          });
    setShortages(generatedRes.shortages);
    if (!generatedRes.questions.length) {
      setPreview([]);
      return;
    }

    const topicNote =
      sourceTopicFilter !== 'all'
        ? `Chủ đề: ${getTopicDisplayLabel(sourceTopicFilter)}. `
        : '';
    const targetCls = state.classes.find((c) => c.id === classId)?.name || classId;
    const newAssignment: Assignment = {
      id: `asg-${Date.now()}`,
      classId,
      title: title.trim() || 'Đề kiểm tra mới',
      instructions: `${topicNote}Đề được trộn chặt chẽ từ Ngân hàng câu hỏi đúng chủ đề đã chọn (tự động đảo đáp án A/B/C/D).`,
      mode,
      durationMinutes: Math.max(5, duration),
      dueDateLabel: 'Mới phát hành hôm nay',
      questions: generatedRes.questions,
      createdAt: Date.now(),
    };
    sfx.complete();
    onPublishAssignment(newAssignment);
    setPreview(generatedRes.questions);
    setPublishedNotice(
      `Đã phát hành "${newAssignment.title}" (${generatedRes.questions.length} câu đúng chủ đề) tới lớp ${targetCls}!`,
    );
  };

  return (
    <div className="space-y-6">
      <div className="rounded-2xl border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-[#161B22]">
        <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-100 pb-4 dark:border-slate-800">
          <div>
            <p className="text-xs font-semibold uppercase tracking-wider text-blue-600 dark:text-blue-400">
              Trình sinh đề chuẩn xác · Chỉ lấy câu hỏi đúng chủ đề từ Ngân hàng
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

        {/* Strict Source Topic Lock Banner */}
        <div className="mt-5 rounded-xl border border-blue-200/80 bg-blue-50/50 p-4 dark:border-blue-900/60 dark:bg-blue-950/25">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <Filter className="h-4 w-4 text-blue-600 dark:text-blue-400" />
              <div>
                <label
                  htmlFor="matrix-source-topic"
                  className="block text-xs font-extrabold text-blue-900 dark:text-blue-200"
                >
                  Chọn chủ đề nguồn từ Ngân hàng câu hỏi
                </label>
                <p className="text-[11px] text-slate-600 dark:text-slate-400">
                  Khi chọn 1 chủ đề cố định, Ma trận sẽ <strong>chỉ lấy đúng các câu hỏi thuộc chủ đề đó</strong> trong Ngân hàng, không bao giờ trộn lẫn chủ đề khác.
                </p>
              </div>
            </div>
            <select
              id="matrix-source-topic"
              value={sourceTopicFilter}
              onChange={(e) => handleSelectSourceTopic(e.target.value)}
              className="min-w-[260px] rounded-xl border border-blue-300 bg-white px-3.5 py-2 text-xs font-extrabold text-slate-900 dark:border-blue-800 dark:bg-slate-900 dark:text-white"
            >
              <option value="all">
                Nhiều chủ đề (mỗi dòng tự chọn đúng chủ đề riêng)
              </option>
              {availableTopics.map((t) => {
                const count = topicQuestionCounts.get(foldVietnamese(t)) || 0;
                return (
                  <option key={t} value={t}>
                    Chỉ lấy chủ đề: {getTopicDisplayLabel(t)} ({count} câu trong kho)
                  </option>
                );
              })}
            </select>
          </div>
        </div>

        {/* Assignment Metadata */}
        <div className="mt-5 grid grid-cols-1 gap-3 md:grid-cols-12">
          <div className="md:col-span-5">
            <label className="block text-xs font-semibold text-slate-500 dark:text-slate-400">
              Tên đề thi / bài tập
            </label>
            <input
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              className="mt-1 w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2 text-sm font-semibold text-slate-900 focus:border-blue-500 focus:bg-white focus:outline-hidden dark:border-slate-700 dark:bg-slate-900 dark:text-white"
            />
          </div>
          <div className="md:col-span-3">
            <label className="block text-xs font-semibold text-slate-500 dark:text-slate-400">
              Giao cho lớp
            </label>
            <select
              value={classId}
              onChange={(e) => setClassId(e.target.value)}
              className="mt-1 w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-sm font-medium text-slate-800 dark:border-slate-700 dark:bg-slate-900 dark:text-white"
            >
              {state.classes.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          </div>
          <div className="md:col-span-2">
            <label className="block text-xs font-semibold text-slate-500 dark:text-slate-400">
              Chế độ
            </label>
            <select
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
            <label className="block text-xs font-semibold text-slate-500 dark:text-slate-400">
              Thời gian (phút)
            </label>
            <input
              type="number"
              min={5}
              max={90}
              value={duration}
              onChange={(e) => setDuration(Number(e.target.value) || 15)}
              className="mt-1 w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 font-mono-num text-sm font-bold text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-white"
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
                <th className="px-2 pb-2.5">Kho đúng chủ đề</th>
                <th className="pb-2.5 pl-2 text-right">Xóa</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {rows.map((row) => {
                const capRow = capacity.rows.find((c) => c.rowId === row.id);
                const ok = capRow ? capRow.shortageOne === 0 : true;
                const locked = sourceTopicFilter !== 'all';
                return (
                  <tr key={row.id}>
                    <td className="py-2.5 pr-3">
                      <select
                        disabled={locked}
                        value={locked ? sourceTopicFilter : row.topic}
                        onChange={(e) => handleUpdateRow(row.id, { topic: e.target.value })}
                        className="w-full rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs font-semibold text-slate-800 disabled:opacity-75 dark:border-slate-700 dark:bg-slate-900 dark:text-white"
                      >
                        {availableTopics.map((t) => {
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
                        {capRow?.exactAvailable ?? 0} khớp mức · {capRow?.topicAvailable ?? 0} trong chủ đề
                      </span>
                    </td>
                    <td className="py-2.5 pl-2 text-right">
                      <button
                        type="button"
                        disabled={rows.length <= 1}
                        onClick={() => setRows((prev) => prev.filter((r) => r.id !== row.id))}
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
              onClick={handleGenerate}
              className="inline-flex items-center gap-1.5 rounded-xl border border-blue-600 px-4 py-2 text-xs font-bold text-blue-600 hover:bg-blue-50 dark:border-blue-400 dark:text-blue-400 dark:hover:bg-blue-950/50"
            >
              <Shuffle className="h-3.5 w-3.5" />
              Trộn đề xem trước
            </button>
            <button
              type="button"
              onClick={handlePublish}
              className="inline-flex items-center gap-1.5 rounded-xl bg-blue-600 px-5 py-2 text-xs font-bold text-white hover:bg-blue-700"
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
                Một số dòng ma trận vượt quá số câu hiện có trong đúng chủ đề:
              </p>
              {shortages.map((s) => (
                <p key={s.rowId}>
                  • Chủ đề <strong>{getTopicDisplayLabel(s.topic)}</strong> ({s.type === 'tf4' ? 'Đúng/Sai 4 ý' : 'Trắc nghiệm'}): yêu cầu {s.requested} câu, ngân hàng hiện có{' '}
                  <strong>{s.picked} câu</strong> (đã giữ nghiêm chỉ lấy câu đúng chủ đề, không trộn chủ đề khác).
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
            Bản xem trước đề vừa trộn ({preview.length} câu đúng chủ đề · Đã đảo đáp án A/B/C/D)
          </h2>
          {preview.length === 0 ? (
            <p className="mt-3 text-xs font-semibold text-amber-700 dark:text-amber-400">
              Không tìm thấy câu hỏi nào khớp đúng chủ đề và dạng câu đã chọn trong Ngân hàng câu hỏi. Hãy thêm câu hỏi vào chủ đề này trong mục Ngân hàng câu hỏi trước.
            </p>
          ) : (
            <div className="mt-4 divide-y divide-slate-100 dark:divide-slate-800">
              {preview.map((q) => (
                <div key={q.questionNumber} className="py-3.5 first:pt-0 last:pb-0">
                  <p className="text-xs font-semibold text-slate-500 dark:text-slate-400">
                    Câu {q.questionNumber} ·{' '}
                    <strong className="text-blue-700 dark:text-blue-400">
                      {getTopicDisplayLabel(q.topic)}
                    </strong>{' '}
                    · {LEVEL_LABELS[q.level]} ·{' '}
                    <span className="font-mono-num">{q.pointsPerQuestion} điểm</span>
                  </p>
                  <p className="mt-1 text-sm font-bold text-slate-900 dark:text-white">{q.prompt}</p>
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
    </div>
  );
}
