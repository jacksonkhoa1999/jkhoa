import { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  ClipboardCheck,
  Clock,
  Coins,
  FileText,
  RefreshCw,
  Send,
  Sparkles,
  Users,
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
  getCompanionStats,
  gradeSubmission,
  LEVEL_LABELS,
  SKILL_SHORT_LABELS,
} from '../lib/engine';
import {
  calculateExamReward,
  getAssignmentRewardPotential,
  getAssignmentTargetClassLabel,
  getStudentVisibleAssignments,
} from '../lib/assignments';
import { COMPANION_CATALOG } from '../data/seed';
import { sfx } from '../lib/audio';
import { QuestionContentBlock } from './QuestionContentBlock';

interface AssignmentsViewProps {
  state: AppState;
  activeStudentId?: string;
  initialAssignmentId?: string | null;
  onConsumeInitialAssignment?: () => void;
  canRefreshFromCloud?: boolean;
  onRefreshAssignments?: () => Promise<void>;
  onOpenCompanion?: () => void;
  onSubmitAssignment: (submission: Submission, missedQuestions: Assignment['questions']) => void;
}

const MODE_LABELS: Record<Assignment['mode'], string> = {
  exam: 'Kiểm tra tính giờ',
  homework: 'Bài tập về nhà',
  practice: 'Ôn luyện tự do',
};

export function AssignmentsView({
  state,
  activeStudentId,
  initialAssignmentId,
  onConsumeInitialAssignment,
  canRefreshFromCloud,
  onRefreshAssignments,
  onOpenCompanion,
  onSubmitAssignment,
}: AssignmentsViewProps) {
  const [activeAssignment, setActiveAssignment] = useState<Assignment | null>(null);
  const [reviewSubmission, setReviewSubmission] = useState<{
    assignment: Assignment;
    submission: Submission;
  } | null>(null);
  const [refreshing, setRefreshing] = useState(false);

  const studentId = activeStudentId || 'stu-me';
  const classAssignments = useMemo(
    () => getStudentVisibleAssignments(state.assignments, state.studentClassId),
    [state.assignments, state.studentClassId],
  );
  const studentClassName =
    state.classes.find((c) => c.id === state.studentClassId)?.name || state.studentClassId;

  // Support jumping directly into an exam from StudentTodayView
  useEffect(() => {
    if (!initialAssignmentId) return;
    const found = classAssignments.find((a) => a.id === initialAssignmentId);
    if (found) {
      setReviewSubmission(null);
      setActiveAssignment(found);
    }
    onConsumeInitialAssignment?.();
  }, [initialAssignmentId, classAssignments, onConsumeInitialAssignment]);

  const handleRefresh = async () => {
    if (!onRefreshAssignments || refreshing) return;
    setRefreshing(true);
    try {
      await onRefreshAssignments();
    } finally {
      setRefreshing(false);
    }
  };

  // Scroll smoothly to top whenever entering an exam or viewing results + rewards
  useEffect(() => {
    if (activeAssignment || reviewSubmission) {
      window.scrollTo({ top: 0, behavior: 'instant' });
    }
  }, [activeAssignment, reviewSubmission]);

  if (activeAssignment) {
    return (
      <ExamRoom
        assignment={activeAssignment}
        onCancel={() => setActiveAssignment(null)}
        onComplete={(answers) => {
          const graded = gradeSubmission(activeAssignment.questions, answers);
          const reward = calculateExamReward(activeAssignment, graded.score, graded.maxScore);
          const submission: Submission = {
            id: `sub-${Date.now()}`,
            assignmentId: activeAssignment.id,
            studentId,
            submittedAt: Date.now(),
            score: graded.score,
            maxScore: graded.maxScore,
            earnedXp: reward.xp,
            earnedCoins: reward.coins,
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
    const rewardFallback = calculateExamReward(assignment, submission.score, submission.maxScore);
    const earnedXp = submission.earnedXp ?? rewardFallback.xp;
    const earnedCoins = submission.earnedCoins ?? rewardFallback.coins;
    const partner = state.companions.find((c) => c.isPartner) || state.companions[0];
    const partnerStats = partner ? getCompanionStats(partner.xp) : getCompanionStats(0);
    const partnerName =
      partner?.nickname ||
      (partner ? COMPANION_CATALOG[partner.species].name : COMPANION_CATALOG.hoalan.name);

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

        {/* Vườn Linh Thú Reward Summary Card */}
        <section
          aria-label="Phần thưởng Vườn Linh Thú"
          className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-amber-200 bg-amber-50/70 p-5 dark:border-amber-900/60 dark:bg-amber-950/25"
        >
          <div className="space-y-1">
            <p className="inline-flex items-center gap-1.5 text-xs font-extrabold uppercase tracking-wider text-amber-700 dark:text-amber-400">
              <Sparkles className="h-4 w-4" />
              Phần thưởng Vườn Linh Thú
            </p>
            <p className="text-sm font-extrabold text-slate-900 dark:text-white">
              {rewardFallback.bonusLabel}
            </p>
            <p className="text-xs text-slate-600 dark:text-slate-300">
              Đã cộng trực tiếp cho <strong>{partnerName}</strong> (Cấp{' '}
              <span className="font-mono-num font-bold">{partnerStats.level}</span> ·{' '}
              <span className="font-mono-num font-bold">{partner?.xp ?? 0} XP</span>)
              {state.activeEgg
                ? ` và sưởi ấm Lò ấp trứng (${state.activeEgg.progressXp}/${state.activeEgg.needXp} XP)`
                : ''}
              . Ví hiện có{' '}
              <strong className="font-mono-num text-amber-700 dark:text-amber-400">
                {state.coins} xu
              </strong>
              .
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <div className="flex items-center gap-2">
              <span className="font-mono-num inline-flex items-center gap-1 rounded-xl bg-blue-600 px-3.5 py-2 text-sm font-extrabold text-white">
                <Sparkles className="h-4 w-4" />+{earnedXp} XP
              </span>
              <span className="font-mono-num inline-flex items-center gap-1 rounded-xl bg-amber-500 px-3.5 py-2 text-sm font-extrabold text-white">
                <Coins className="h-4 w-4" />+{earnedCoins} xu
              </span>
            </div>
            {onOpenCompanion && (
              <button
                type="button"
                onClick={() => {
                  sfx.pop();
                  onOpenCompanion();
                }}
                className="inline-flex items-center gap-1.5 rounded-xl border border-amber-300 bg-white px-4 py-2 text-xs font-extrabold text-amber-800 transition hover:bg-amber-100 dark:border-amber-800 dark:bg-slate-900 dark:text-amber-300 dark:hover:bg-amber-950/60"
              >
                Vào Vườn Linh Thú
                <ArrowRight className="h-3.5 w-3.5" />
              </button>
            )}
          </div>
        </section>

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
                <QuestionContentBlock question={q} variant="exam" className="mt-3" />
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
      <div className="flex flex-wrap items-start justify-between gap-4 rounded-2xl border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-[#161B22]">
        <div className="max-w-2xl">
          <div className="flex flex-wrap items-center gap-2">
            <p className="text-xs font-semibold uppercase tracking-wider text-blue-600 dark:text-blue-400">
              Chuẩn đề thi Tiếng Anh GD&ĐT 2025
            </p>
            <span className="text-slate-300 dark:text-slate-700">·</span>
            <span className="inline-flex items-center gap-1 text-xs font-bold text-slate-600 dark:text-slate-300">
              <Users className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" />
              {studentClassName}
            </span>
          </div>
          <h1 className="mt-1 text-2xl font-extrabold text-slate-900 dark:text-white">
            Bài tập & Phòng thi Tính giờ
          </h1>
          <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
            Hỗ trợ chấm điểm từng phần cho câu Đúng/Sai 4 ý (1 ý = 10%, 2 ý = 25%, 3 ý = 50%, 4 ý = 100%). Đề giáo viên phát hành cho lớp của bạn hoặc toàn trường sẽ xuất hiện ngay tại đây.
          </p>
        </div>

        {canRefreshFromCloud && onRefreshAssignments && (
          <button
            type="button"
            disabled={refreshing}
            onClick={() => void handleRefresh()}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2 text-xs font-bold text-slate-700 transition hover:bg-slate-100 disabled:opacity-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${refreshing ? 'animate-spin' : ''}`} />
            {refreshing ? 'Đang cập nhật...' : 'Cập nhật đề mới'}
          </button>
        )}
      </div>

      {classAssignments.length === 0 ? (
        <div className="flex flex-col items-center justify-center rounded-2xl border border-dashed border-slate-300 bg-white px-6 py-12 text-center dark:border-slate-700 dark:bg-[#161B22]">
          <ClipboardCheck className="h-10 w-10 text-slate-400 dark:text-slate-500" />
          <h2 className="mt-3 text-base font-extrabold text-slate-900 dark:text-white">
            Chưa có bài kiểm tra nào cho {studentClassName}
          </h2>
          <p className="mt-1 max-w-md text-xs leading-relaxed text-slate-500 dark:text-slate-400">
            Khi giáo viên phát hành đề mới từ mục Ma trận sinh đề (chọn lớp của bạn hoặc Tất cả các lớp), bài kiểm tra sẽ hiển thị ngay tại đây để bạn vào làm bài.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          {classAssignments.map((asg) => {
            const latestSub = [...state.submissions]
              .reverse()
              .find((s) => s.assignmentId === asg.id && s.studentId === studentId);
            const totalPts =
              Math.round(
                asg.questions.reduce((sum, q) => sum + q.pointsPerQuestion, 0) * 100,
              ) / 100;
            const targetLabel = getAssignmentTargetClassLabel(asg.classId, state.classes);
            const rewardPot = getAssignmentRewardPotential(asg);

            return (
              <article
                key={asg.id}
                className="flex flex-col justify-between rounded-2xl border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-[#161B22]"
              >
                <div>
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs font-semibold text-slate-500 dark:text-slate-400">
                    <div className="flex items-center gap-2">
                      <span className="text-blue-600 dark:text-blue-400">
                        {MODE_LABELS[asg.mode]}
                      </span>
                      {!latestSub && (
                        <span className="rounded-md bg-amber-100 px-1.5 py-0.5 text-[11px] font-extrabold text-amber-800 dark:bg-amber-950/60 dark:text-amber-300">
                          Chưa làm
                        </span>
                      )}
                    </div>
                    <span>{asg.dueDateLabel}</span>
                  </div>
                  <h2 className="mt-2 text-lg font-extrabold text-slate-900 dark:text-white">
                    {asg.title}
                  </h2>
                  <p className="mt-1 text-[11px] font-semibold text-emerald-700 dark:text-emerald-400">
                    Đối tượng: {targetLabel}
                  </p>
                  {asg.instructions && (
                    <p className="mt-1.5 text-xs leading-relaxed text-slate-600 dark:text-slate-400">
                      {asg.instructions}
                    </p>
                  )}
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

                  {/* Vườn Linh Thú Reward Strip */}
                  <div className="mt-3 flex flex-wrap items-center gap-2 rounded-xl border border-amber-200/80 bg-amber-50/60 px-3 py-2 text-xs font-bold dark:border-amber-900/50 dark:bg-amber-950/20">
                    <Sparkles className="h-3.5 w-3.5 shrink-0 text-blue-600 dark:text-blue-400" />
                    <span className="text-slate-700 dark:text-slate-200">Thưởng Vườn Linh Thú:</span>
                    <span className="font-mono-num text-blue-700 dark:text-blue-300">
                      +{rewardPot.minXp}–{rewardPot.maxXp} XP
                    </span>
                    <span className="text-slate-400">·</span>
                    <span className="font-mono-num inline-flex items-center gap-1 text-amber-700 dark:text-amber-400">
                      <Coins className="h-3.5 w-3.5" />+{rewardPot.minCoins}–{rewardPot.maxCoins} xu
                    </span>
                  </div>
                </div>

                <div className="mt-5 flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-4 dark:border-slate-800">
                  {latestSub ? (
                    <button
                      type="button"
                      onClick={() => setReviewSubmission({ assignment: asg, submission: latestSub })}
                      className="font-mono-num text-xs font-bold text-emerald-600 hover:underline dark:text-emerald-400"
                    >
                      Đã nộp: {latestSub.score}/{latestSub.maxScore} điểm · Xem lời giải
                    </button>
                  ) : (
                    <span className="text-xs text-slate-500 dark:text-slate-400">
                      Sẵn sàng vào phòng thi
                    </span>
                  )}

                  <button
                    type="button"
                    onClick={() => {
                      sfx.pop();
                      setActiveAssignment(asg);
                    }}
                    className="rounded-xl bg-blue-600 px-4 py-2 text-xs font-bold text-white transition hover:bg-blue-700"
                  >
                    {latestSub ? 'Làm lại' : 'Bắt đầu làm bài'}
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

function ExamRoom({
  assignment,
  onCancel,
  onComplete,
}: {
  assignment: Assignment;
  onCancel: () => void;
  onComplete: (answers: StudentAnswerMap) => void;
}) {
  const [secondsLeft, setSecondsLeft] = useState(Math.max(1, assignment.durationMinutes) * 60);
  const [answers, setAnswers] = useState<StudentAnswerMap>({});
  const [confirmSubmit, setConfirmSubmit] = useState(false);

  const answersRef = useRef<StudentAnswerMap>(answers);
  answersRef.current = answers;
  const onCompleteRef = useRef(onComplete);
  onCompleteRef.current = onComplete;
  const submittedRef = useRef(false);

  const triggerSubmit = (currentAnswers: StudentAnswerMap) => {
    if (submittedRef.current) return;
    submittedRef.current = true;
    onCompleteRef.current(currentAnswers);
  };

  useEffect(() => {
    const id = window.setInterval(() => {
      setSecondsLeft((prev) => {
        if (prev <= 1) {
          window.clearInterval(id);
          window.setTimeout(() => triggerSubmit(answersRef.current), 0);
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
      {/* Sticky Exam Bar (positioned cleanly below the h-16 main header) */}
      <div className="sticky top-[72px] z-20 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-white/95 px-5 py-3.5 shadow-sm backdrop-blur-sm dark:border-slate-800 dark:bg-[#161B22]/95">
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
                onClick={() => triggerSubmit(answers)}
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

              <QuestionContentBlock question={q} variant="exam" className="mt-3" />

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

      {/* Bottom Submit Action Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-white px-5 py-4 dark:border-slate-800 dark:bg-[#161B22]">
        <p className="font-mono-num text-xs font-semibold text-slate-600 dark:text-slate-300">
          Hoàn thành {answeredCount}/{assignment.questions.length} câu hỏi
        </p>
        {confirmSubmit ? (
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => triggerSubmit(answers)}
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
            className="inline-flex items-center gap-1.5 rounded-xl bg-blue-600 px-5 py-2 text-xs font-bold text-white hover:bg-blue-700"
          >
            <Send className="h-3.5 w-3.5" />
            Nộp bài kiểm tra
          </button>
        )}
      </div>
    </div>
  );
}
