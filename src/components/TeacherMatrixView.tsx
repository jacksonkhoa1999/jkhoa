import { useEffect, useMemo, useState } from 'react';
import { CheckCircle2, Plus, Send, Shuffle, Trash2 } from 'lucide-react';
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
  formatCorrectAnswer,
  generateExamFromMatrix,
  LEVEL_LABELS,
  SKILL_SHORT_LABELS,
  SKILL_TOPICS,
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
  const [title, setTitle] = useState('Đề kiểm tra tổng hợp từ Ma trận thông minh');
  const [classId, setClassId] = useState(state.classes[0]?.id || 'cls-10a1');
  const [mode, setMode] = useState<AssignmentMode>('exam');
  const [duration, setDuration] = useState(15);
  const [rows, setRows] = useState<ExamMatrixRow[]>([
    { id: 'm-1', topic: 'Grammar & Tenses', level: 'nb', type: 'mcq', count: 2, pointsPerQuestion: 1 },
    { id: 'm-2', topic: 'Vocabulary & Collocations', level: 'th', type: 'mcq', count: 2, pointsPerQuestion: 1 },
    { id: 'm-3', topic: 'Sentence Transformation & Clauses', level: 'vd', type: 'mcq', count: 1, pointsPerQuestion: 2 },
    { id: 'm-4', topic: 'Reading Comprehension', level: 'vd', type: 'tf4', count: 1, pointsPerQuestion: 4 },
  ]);
  const [preview, setPreview] = useState<GeneratedExamQuestion[] | null>(null);
  const [publishedNotice, setPublishedNotice] = useState<string>('');

  // Pre-fill remedial matrix if teacher jumped from Class Weakness Heatmap
  useEffect(() => {
    if (!presetTopic) return;
    const shortName = SKILL_SHORT_LABELS[presetTopic] || presetTopic;
    setTitle(`Đề bù lỗ hổng chuyên đề: ${shortName}`);
    setMode('practice');
    setDuration(15);
    setRows([
      { id: `rem-1-${Date.now()}`, topic: presetTopic, level: 'nb', type: 'mcq', count: 1, pointsPerQuestion: 1.5 },
      { id: `rem-2-${Date.now()}`, topic: presetTopic, level: 'th', type: 'mcq', count: 2, pointsPerQuestion: 2 },
      { id: `rem-3-${Date.now()}`, topic: presetTopic, level: 'vd', type: 'mcq', count: 1, pointsPerQuestion: 2 },
      { id: `rem-4-${Date.now()}`, topic: presetTopic, level: 'vd', type: 'tf4', count: 1, pointsPerQuestion: 2.5 },
    ]);
    setPreview(null);
    onClearPreset();
  }, [presetTopic, onClearPreset]);

  const capacity = useMemo(
    () => evaluateMatrixCapacity(state.questionBank, rows, 1),
    [state.questionBank, rows],
  );

  const handleUpdateRow = (id: string, patch: Partial<ExamMatrixRow>) => {
    setRows((prev) => prev.map((r) => (r.id === id ? { ...r, ...patch } : r)));
  };

  const handleAddRow = () => {
    setRows((prev) => [
      ...prev,
      {
        id: `m-${Date.now()}`,
        topic: SKILL_TOPICS[prev.length % SKILL_TOPICS.length],
        level: 'th',
        type: 'mcq',
        count: 1,
        pointsPerQuestion: 1,
      },
    ]);
  };

  const handleGenerate = () => {
    sfx.pop();
    const res = generateExamFromMatrix(state.questionBank, rows);
    setPreview(res.questions);
    setPublishedNotice('');
  };

  const handlePublish = () => {
    const questions = preview || generateExamFromMatrix(state.questionBank, rows).questions;
    const newAssignment: Assignment = {
      id: `asg-${Date.now()}`,
      classId,
      title: title.trim() || 'Đề kiểm tra mới',
      instructions:
        'Đề được trộn tự động từ Ma trận chuẩn GD&ĐT (tự động đảo đáp án A/B/C/D). Học sinh hoàn thành đúng hạn để cập nhật bản đồ tri thức.',
      mode,
      durationMinutes: Math.max(5, duration),
      dueDateLabel: 'Mới phát hành hôm nay',
      questions,
      createdAt: Date.now(),
    };
    sfx.complete();
    onPublishAssignment(newAssignment);
    setPreview(questions);
    setPublishedNotice(
      `Đã phát hành "${newAssignment.title}" (${questions.length} câu) tới học sinh lớp ${classId.replace('cls-', '').toUpperCase()}! Hãy chuyển sang vai trò Học sinh -> Bài tập để trải nghiệm.`,
    );
  };

  return (
    <div className="space-y-6">
      <div className="rounded-2xl border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-[#161B22]">
        <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-100 pb-4 dark:border-slate-800">
          <div>
            <p className="text-xs font-semibold uppercase tracking-wider text-blue-600 dark:text-blue-400">
              Trình sinh đề thông minh · Tự động đảo đáp án A/B/C/D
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
                <th className="pb-2.5 pr-3">Chuyên đề</th>
                <th className="px-2 pb-2.5">Mức độ</th>
                <th className="px-2 pb-2.5">Dạng câu</th>
                <th className="px-2 pb-2.5">Số câu</th>
                <th className="px-2 pb-2.5">Điểm/câu</th>
                <th className="px-2 pb-2.5">Kho sẵn có</th>
                <th className="pb-2.5 pl-2 text-right">Xóa</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {rows.map((row) => {
                const capRow = capacity.rows.find((c) => c.rowId === row.id);
                const ok = capRow ? capRow.shortageOne === 0 : true;
                return (
                  <tr key={row.id}>
                    <td className="py-2.5 pr-3">
                      <select
                        value={row.topic}
                        onChange={(e) => handleUpdateRow(row.id, { topic: e.target.value })}
                        className="w-full rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs font-semibold text-slate-800 dark:border-slate-700 dark:bg-slate-900 dark:text-white"
                      >
                        {SKILL_TOPICS.map((t) => (
                          <option key={t} value={t}>
                            {SKILL_SHORT_LABELS[t]}
                          </option>
                        ))}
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
                        max={10}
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
                      <span className={ok ? 'text-emerald-600 dark:text-emerald-400' : 'text-amber-600 dark:text-amber-400'}>
                        {capRow?.exactAvailable ?? 0} khớp · {capRow?.topicAvailable ?? 0} cùng chủ đề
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

        {publishedNotice && (
          <div className="mt-4 flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50/70 px-4 py-3 text-xs font-bold text-emerald-800 dark:border-emerald-900 dark:bg-emerald-950/40 dark:text-emerald-300">
            <CheckCircle2 className="h-4 w-4 shrink-0" />
            <span>{publishedNotice}</span>
          </div>
        )}
      </div>

      {/* Generated Exam Preview */}
      {preview && (
        <section className="rounded-2xl border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-[#161B22]">
          <h2 className="text-base font-extrabold text-slate-900 dark:text-white">
            Bản xem trước đề vừa trộn ({preview.length} câu · Đã đảo đáp án A/B/C/D)
          </h2>
          <div className="mt-4 divide-y divide-slate-100 dark:divide-slate-800">
            {preview.map((q) => (
              <div key={q.questionNumber} className="py-3.5 first:pt-0 last:pb-0">
                <p className="text-xs font-semibold text-slate-500 dark:text-slate-400">
                  Câu {q.questionNumber} · {SKILL_SHORT_LABELS[q.topic] || q.topic} · {LEVEL_LABELS[q.level]} ·{' '}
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
        </section>
      )}
    </div>
  );
}
