import { useEffect, useState } from 'react';
import {
  ArrowLeft,
  CheckCircle2,
  Clock,
  FileText,
  Send,
  XCircle,
} from 'lucide-react';
import type {
  AppState,
  Assignment,
  StudentAnswerMap,
  Submission,
} from '../types';
import {
  formatCorrectAnswer,
  gradeSubmission,
  LEVEL_LABELS,
  SKILL_SHORT_LABELS,
} from '../lib/engine';
import { sfx } from '../lib/audio';

interface AssignmentsViewProps {
  state: AppState;
  activeStudentId?: string;
  onSubmitAssignment: (submission: Submission, missedQuestions: Assignment['questions']) => void;
}

const MODE_LABELS: Record<Assignment['mode'], string> = {
  exam: 'Kiểm tra tính giờ',
  homework: 'Bài tập về nhà',
  practice: 'Ôn luyện tự do',
};

export function AssignmentsView({ state, activeStudentId, onSubmitAssignment }: AssignmentsViewProps) {
  const [activeAssignment, setActiveAssignment] = useState<Assignment | null>(null);
  const [reviewSubmission, setReviewSubmission] = useState<{
    assignment: Assignment;
    submission: Submission;
  } | null>(null);

  const studentId = activeStudentId || 'stu-me';
  const classAssignments = state.assignments.filter((a) => a.classId === state.studentClassId);

  if (activeAssignment) {
    return (
      <ExamRoom
        assignment={activeAssignment}
        onCancel={() => setActiveAssignment(null)}
        onComplete={(answers) => {
          const graded = gradeSubmission(activeAssignment.questions, answers);
          const submission: Submission = {
            id: `sub-${Date.now()}`,
            assignmentId: activeAssignment.id,
            studentId,
            submittedAt: Date.now(),
            score: graded.score,
            maxScore: graded.maxScore,
            answers,
            details: graded.details,
          };
          sfx.complete();
          onSubmitAssignment(submission, graded.missedQuestions);
          setReviewSubmission({ assignment: activeAssignment, submission });
          setActiveAssignment(null);
        }}
      />
    );
  }

  if (reviewSubmission) {
    const { assignment, submission } = reviewSubmission;
    const pct = Math.round((submission.score / Math.max(0.01, submission.maxScore)) * 100);
    return (
      <div className="space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-[#161B22]">
          <div>
            <button
              type="button"
              onClick={() => setReviewSubmission(null)}
              className="inline-flex items-center gap-1.5 text-xs font-bold text-blue-600 hover:underline dark:text-blue-400"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              Quay lại danh sách bài tập
            </button>
            <h1 className="mt-2 text-2xl font-extrabold text-slate-900 dark:text-white">
              Kết quả: {assignment.title}
            </h1>
            <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
              Các câu làm sai đã tự động đồng bộ sang Trạm Cấp Cứu Lỗi Sai & Bản đồ Tri thức.
            </p>
          </div>
          <div className="text-right">
            <p className="text-xs font-semibold text-slate-500 dark:text-slate-400">Điểm số</p>
            <p className="font-mono-num text-3xl font-extrabold text-blue-600 dark:text-blue-400">
              {submission.score}/{submission.maxScore}
            </p>
            <p className="font-mono-num text-xs font-bold text-slate-600 dark:text-slate-300">
              Đạt {pct}%
            </p>
          </div>
        </div>

        <div className="space-y-4">
          {assignment.questions.map((q) => {
            const detail = submission.details.find((d) => d.questionNumber === q.questionNumber);
            const isOk = Boolean(detail?.correct);
            return (
              <div
                key={q.questionNumber}
                className="rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-[#161B22]"
              >
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs font-semibold">
                  <span className="text-slate-500 dark:text-slate-400">
                    Câu {q.questionNumber} · {SKILL_SHORT_LABELS[q.topic] || q.topic} · {LEVEL_LABELS[q.level]} ·{' '}
                    {q.type === 'tf4' ? 'Đúng/Sai 4 ý (GD&ĐT)' : 'Trắc nghiệm ABCD'}
                  </span>
                  <span
                    className={`font-mono-num inline-flex items-center gap-1 font-bold ${
                      isOk ? 'text-emerald-600 dark:text-emerald-400' : 'text-rose-600 dark:text-rose-400'
                    }`}
                  >
                    {isOk ? <CheckCircle2 className="h-4 w-4" /> : <XCircle className="h-4 w-4" />}
                    {detail?.earned ?? 0}/{q.pointsPerQuestion} điểm
                  </span>
                </div>
                <p className="mt-2.5 text-sm font-bold text-slate-900 dark:text-white">{q.prompt}</p>
                <p className="mt-2 text-xs font-bold text-emerald-700 dark:text-emerald-400">
                  Đáp án chuẩn: {formatCorrectAnswer(q)}
                </p>
                {q.explanation && (
                  <p className="mt-1 text-xs leading-relaxed text-slate-600 dark:text-slate-400">
                    Giải thích: {q.explanation}
                  </p>
                )}
              </div>
            );
          })}
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="rounded-2xl border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-[#161B22]">
        <p className="text-xs font-semibold uppercase tracking-wider text-blue-600 dark:text-blue-400">
          Chuẩn đề thi Tiếng Anh GD&ĐT 2025
        </p>
        <h1 className="mt-1 text-2xl font-extrabold text-slate-900 dark:text-white">
          Bài tập & Phòng thi Tính giờ
        </h1>
        <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
          Hỗ trợ chấm điểm từng phần cho câu Đúng/Sai 4 ý (1 ý = 10%, 2 ý = 25%, 3 ý = 50%, 4 ý = 100%). Đề giáo viên mới tạo từ Ma trận sẽ xuất hiện ngay tại đây.
        </p>
      </div>

      <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
        {classAssignments.map((asg) => {
          const latestSub = [...state.submissions]
            .reverse()
            .find((s) => s.assignmentId === asg.id && s.studentId === studentId);
          const totalPts = Math.round(
            asg.questions.reduce((sum, q) => sum + q.pointsPerQuestion, 0) * 100,
          ) / 100;

          return (
            <article
              key={asg.id}
              className="flex flex-col justify-between rounded-2xl border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-[#161B22]"
            >
              <div>
                <div className="flex items-center justify-between gap-2 text-xs font-semibold text-slate-500 dark:text-slate-400">
                  <span className="text-blue-600 dark:text-blue-400">{MODE_LABELS[asg.mode]}</span>
                  <span>{asg.dueDateLabel}</span>
                </div>
                <h2 className="mt-2 text-lg font-extrabold text-slate-900 dark:text-white">
                  {asg.title}
                </h2>
                <p className="mt-1.5 text-xs leading-relaxed text-slate-600 dark:text-slate-400">
                  {asg.instructions}
                </p>
                <div className="mt-4 flex flex-wrap items-center gap-4 text-xs font-semibold text-slate-600 dark:text-slate-300">
                  <span className="inline-flex items-center gap-1">
                    <FileText className="h-3.5 w-3.5 text-slate-400" />
                    <span className="font-mono-num">{asg.questions.length}</span> câu hỏi
                  </span>
                  <span className="inline-flex items-center gap-1">
                    <Clock className="h-3.5 w-3.5 text-slate-400" />
                    <span className="font-mono-num">{asg.durationMinutes}</span> phút
                  </span>
                  <span className="font-mono-num">Thang {totalPts} điểm</span>
                </div>
              </div>

              <div className="mt-5 flex items-center justify-between border-t border-slate-100 pt-4 dark:border-slate-800">
                {latestSub ? (
                  <button
                    type="button"
                    onClick={() => setReviewSubmission({ assignment: asg, submission: latestSub })}
                    className="font-mono-num text-xs font-bold text-emerald-600 hover:underline dark:text-emerald-400"
                  >
                    Đã nộp: {latestSub.score}/{latestSub.maxScore} điểm · Xem lời giải
                  </button>
                ) : (
                  <span className="text-xs text-slate-500 dark:text-slate-400">Chưa làm bài</span>
                )}

                <button
                  type="button"
                  onClick={() => {
                    sfx.pop();
                    setActiveAssignment(asg);
                  }}
                  className="rounded-xl bg-blue-600 px-4 py-2 text-xs font-bold text-white hover:bg-blue-700"
                >
                  {latestSub ? 'Làm lại' : 'Bắt đầu làm bài'}
                </button>
              </div>
            </article>
          );
        })}
      </div>
    </div>
  );
}

function ExamRoom({
  assignment,
  onCancel,
  onComplete,
}: {
  assignment: Assignment;
  onCancel: () => void;
  onComplete: (answers: StudentAnswerMap) => void;
}) {
  const [secondsLeft, setSecondsLeft] = useState(assignment.durationMinutes * 60);
  const [answers, setAnswers] = useState<StudentAnswerMap>({});
  const [confirmSubmit, setConfirmSubmit] = useState(false);

  useEffect(() => {
    const id = window.setInterval(() => {
      setSecondsLeft((prev) => {
        if (prev <= 1) {
          window.clearInterval(id);
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
    return () => window.clearInterval(id);
  }, []);

  const mm = String(Math.floor(secondsLeft / 60)).padStart(2, '0');
  const ss = String(secondsLeft % 60).padStart(2, '0');

  const answeredCount = assignment.questions.filter((q) => {
    const ans = answers[String(q.questionNumber)];
    if (!ans) return false;
    if (q.type === 'mcq') return typeof ans === 'string';
    return typeof ans === 'object' && Object.keys(ans).length === 4;
  }).length;

  return (
    <div className="space-y-5">
      {/* Sticky Exam Bar */}
      <div className="sticky top-0 z-20 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-white/95 px-5 py-3.5 backdrop-blur-sm dark:border-slate-800 dark:bg-[#161B22]/95">
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={onCancel}
            className="rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-bold text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300"
          >
            Thoát
          </button>
          <div>
            <h2 className="text-sm font-extrabold text-slate-900 dark:text-white line-clamp-1">
              {assignment.title}
            </h2>
            <p className="font-mono-num text-xs text-slate-500 dark:text-slate-400">
              Đã trả lời {answeredCount}/{assignment.questions.length} câu
            </p>
          </div>
        </div>

        <div className="flex items-center gap-3">
          <span
            className={`font-mono-num inline-flex items-center gap-1.5 text-sm font-extrabold ${
              secondsLeft < 120 ? 'text-rose-600 dark:text-rose-400' : 'text-slate-900 dark:text-white'
            }`}
          >
            <Clock className="h-4 w-4" />
            {mm}:{ss}
          </span>
          {confirmSubmit ? (
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => onComplete(answers)}
                className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-4 py-2 text-xs font-bold text-white hover:bg-emerald-700"
              >
                Xác nhận nộp bài
              </button>
              <button
                type="button"
                onClick={() => setConfirmSubmit(false)}
                className="text-xs font-semibold text-slate-500 hover:text-slate-800 dark:text-slate-400"
              >
                Hủy
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => setConfirmSubmit(true)}
              className="inline-flex items-center gap-1.5 rounded-xl bg-blue-600 px-4 py-2 text-xs font-bold text-white hover:bg-blue-700"
            >
              <Send className="h-3.5 w-3.5" />
              Nộp bài
            </button>
          )}
        </div>
      </div>

      {/* Question List */}
      <div className="space-y-4">
        {assignment.questions.map((q) => {
          const qKey = String(q.questionNumber);
          const currentAns = answers[qKey];
          return (
            <div
              key={q.questionNumber}
              className="rounded-2xl border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-[#161B22]"
            >
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs font-semibold text-slate-500 dark:text-slate-400">
                <span>
                  Câu {q.questionNumber} · {SKILL_SHORT_LABELS[q.topic] || q.topic} · {LEVEL_LABELS[q.level]}
                </span>
                <span className="font-mono-num text-blue-600 dark:text-blue-400">
                  {q.pointsPerQuestion} điểm
                </span>
              </div>

              <p className="mt-3 text-base font-bold leading-relaxed text-slate-900 dark:text-white">
                {q.prompt}
              </p>

              {q.type === 'mcq' && q.options && (
                <div className="mt-4 grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                  {(['A', 'B', 'C', 'D'] as const).map((letter) => {
                    const selected = currentAns === letter;
                    return (
                      <button
                        key={letter}
                        type="button"
                        onClick={() => setAnswers((prev) => ({ ...prev, [qKey]: letter }))}
                        className={`flex items-start gap-3 rounded-xl border-2 px-4 py-3 text-left text-sm font-medium transition ${
                          selected
                            ? 'border-blue-600 bg-blue-50 text-blue-950 dark:border-blue-500 dark:bg-blue-950/60 dark:text-white'
                            : 'border-slate-200 text-slate-800 hover:border-slate-300 dark:border-slate-700 dark:text-slate-200'
                        }`}
                      >
                        <span className="font-mono-num font-extrabold text-blue-600 dark:text-blue-400">
                          {letter}.
                        </span>
                        <span>{q.options![letter]}</span>
                      </button>
                    );
                  })}
                </div>
              )}

              {q.type === 'tf4' && q.statements && (
                <div className="mt-4 divide-y divide-slate-100 rounded-xl border border-slate-200 dark:divide-slate-800 dark:border-slate-700">
                  {(['a', 'b', 'c', 'd'] as const).map((sub) => {
                    const obj =
                      currentAns && typeof currentAns === 'object'
                        ? (currentAns as Partial<Record<'a' | 'b' | 'c' | 'd', boolean>>)
                        : {};
                    const val = obj[sub];
                    return (
                      <div
                        key={sub}
                        className="flex flex-col gap-2.5 px-4 py-3 sm:flex-row sm:items-center sm:justify-between"
                      >
                        <p className="text-sm text-slate-800 dark:text-slate-200">
                          <strong className="font-mono-num text-blue-600 dark:text-blue-400">{sub})</strong>{' '}
                          {q.statements![sub]}
                        </p>
                        <div className="flex shrink-0 items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() =>
                              setAnswers((prev) => ({
                                ...prev,
                                [qKey]: { ...obj, [sub]: true },
                              }))
                            }
                            className={`rounded-lg px-3.5 py-1.5 text-xs font-bold transition ${
                              val === true
                                ? 'bg-emerald-600 text-white'
                                : 'border border-slate-200 text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300'
                            }`}
                          >
                            Đúng
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              setAnswers((prev) => ({
                                ...prev,
                                [qKey]: { ...obj, [sub]: false },
                              }))
                            }
                            className={`rounded-lg px-3.5 py-1.5 text-xs font-bold transition ${
                              val === false
                                ? 'bg-rose-600 text-white'
                                : 'border border-slate-200 text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300'
                            }`}
                          >
                            Sai
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}
