import type {
  Assignment,
  AssignmentMode,
  ClassRoom,
  GeneratedExamQuestion,
  Submission,
} from '../types';

export const ALL_CLASSES_ID = 'all';

/**
 * Resolve a safe target classId for publishing an assignment.
 * Supports ALL_CLASSES_ID ('all') or any existing class id, falling back safely
 * if the previously selected class was deleted.
 */
export function resolvePublishClassId(
  classes: ClassRoom[],
  requestedClassId: string,
): string {
  const trimmed = String(requestedClassId || '').trim();
  if (trimmed === ALL_CLASSES_ID) {
    return ALL_CLASSES_ID;
  }
  if (trimmed && classes.some((c) => c.id === trimmed)) {
    return trimmed;
  }
  return classes[0]?.id || ALL_CLASSES_ID;
}

/**
 * Determine whether an assignment should be visible to a student in `studentClassId`.
 * Assignments targeted to 'all' (or with empty classId) are visible to every student.
 */
export function isAssignmentVisibleToStudent(
  assignment: Assignment,
  studentClassId: string,
): boolean {
  const target = String(assignment.classId || '').trim();
  if (!target || target === ALL_CLASSES_ID) {
    return true;
  }
  return target === studentClassId;
}

/**
 * Return assignments visible to a student, sorted newest-first so newly published
 * teacher exams always appear at the top of the student's list.
 */
export function getStudentVisibleAssignments(
  assignments: Assignment[],
  studentClassId: string,
): Assignment[] {
  return assignments
    .filter((asg) => isAssignmentVisibleToStudent(asg, studentClassId))
    .sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
}

/**
 * Return visible assignments that the given student has not submitted yet.
 */
export function getPendingStudentAssignments(
  assignments: Assignment[],
  submissions: Submission[],
  studentClassId: string,
  studentId: string,
): Assignment[] {
  const submittedIds = new Set(
    submissions
      .filter((s) => s.studentId === studentId)
      .map((s) => s.assignmentId),
  );
  return getStudentVisibleAssignments(assignments, studentClassId).filter(
    (asg) => !submittedIds.has(asg.id),
  );
}

/**
 * Human-readable target class label for teacher & student UI badges.
 */
export function getAssignmentTargetClassLabel(
  classId: string,
  classes: ClassRoom[],
): string {
  const trimmed = String(classId || '').trim();
  if (!trimmed || trimmed === ALL_CLASSES_ID) {
    return 'Tất cả các lớp';
  }
  return classes.find((c) => c.id === trimmed)?.name || trimmed;
}

export interface ExamRewardConfig {
  maxXp: number;
  maxCoins: number;
  minXp: number;
  minCoins: number;
}

export interface ExamRewardEarned {
  xp: number;
  coins: number;
  accuracyPct: number;
  bonusLabel: string;
}

/**
 * Determine the XP and coin reward range for an exam/assignment to feed Vườn Linh Thú.
 * Every exam always guarantees positive XP and coins upon completion, scaling up with score.
 */
export function getAssignmentRewardPotential(
  assignment?: Pick<Assignment, 'mode' | 'questions' | 'rewardXp' | 'rewardCoins'> | null,
): ExamRewardConfig {
  const mode: AssignmentMode = assignment?.mode || 'exam';
  const qCount = Math.max(1, assignment?.questions?.length || 5);

  const defaultMaxXp =
    mode === 'exam'
      ? Math.min(200, Math.max(40, qCount * 10))
      : mode === 'homework'
        ? Math.min(160, Math.max(30, qCount * 8))
        : Math.min(120, Math.max(25, qCount * 6));

  const defaultMaxCoins =
    mode === 'exam'
      ? Math.min(120, Math.max(25, qCount * 5))
      : mode === 'homework'
        ? Math.min(100, Math.max(20, qCount * 4))
        : Math.min(80, Math.max(15, qCount * 3));

  const maxXp =
    typeof assignment?.rewardXp === 'number' && Number.isFinite(assignment.rewardXp) && assignment.rewardXp > 0
      ? Math.min(500, Math.max(15, Math.round(assignment.rewardXp)))
      : defaultMaxXp;

  const maxCoins =
    typeof assignment?.rewardCoins === 'number' && Number.isFinite(assignment.rewardCoins) && assignment.rewardCoins > 0
      ? Math.min(300, Math.max(10, Math.round(assignment.rewardCoins)))
      : defaultMaxCoins;

  const minXp = Math.min(maxXp, Math.max(15, Math.round(maxXp * 0.4)));
  const minCoins = Math.min(maxCoins, Math.max(10, Math.round(maxCoins * 0.4)));

  return { maxXp, maxCoins, minXp, minCoins };
}

/**
 * Compute earned XP and coins for Vườn Linh Thú based on student exam score.
 * Guarantees at least (minXp, minCoins) for completing any exam and scales linearly up to (maxXp, maxCoins).
 */
export function calculateExamReward(
  assignment: Pick<Assignment, 'mode' | 'questions' | 'rewardXp' | 'rewardCoins'> | undefined | null,
  score: number,
  maxScore: number,
): ExamRewardEarned {
  const { maxXp, maxCoins, minXp, minCoins } = getAssignmentRewardPotential(assignment);
  const safeMax = Math.max(0, Number(maxScore) || 0);
  const safeScore = Math.max(0, Number(score) || 0);
  const ratio = safeMax > 0 ? Math.max(0, Math.min(1, safeScore / safeMax)) : 0;
  const accuracyPct = Math.round(ratio * 100);

  const xp = Math.round(minXp + (maxXp - minXp) * ratio);
  const coins = Math.round(minCoins + (maxCoins - minCoins) * ratio);

  let bonusLabel = 'Khích lệ hoàn thành bài · Cộng XP & Xu cho Vườn Linh Thú';
  if (accuracyPct >= 90) {
    bonusLabel = 'Xuất sắc · Nhận thưởng tối đa cho Vườn Linh Thú';
  } else if (accuracyPct >= 70) {
    bonusLabel = 'Làm bài tốt · Cộng thưởng XP & Xu cho Vườn Linh Thú';
  } else if (accuracyPct >= 50) {
    bonusLabel = 'Hoàn thành tốt · Đã cộng XP & Xu nuôi Linh thú';
  }

  return { xp, coins, accuracyPct, bonusLabel };
}

/**
 * Build a clean, normalized Assignment ready to publish to students.
 */
export function buildPublishedAssignment(input: {
  id?: string;
  title: string;
  requestedClassId: string;
  classes: ClassRoom[];
  mode: AssignmentMode;
  durationMinutes: number;
  instructions: string;
  questions: GeneratedExamQuestion[];
  rewardXp?: number;
  rewardCoins?: number;
  createdAt?: number;
}): Assignment {
  const now = input.createdAt ?? Date.now();
  const normalizedClassId = resolvePublishClassId(
    input.classes,
    input.requestedClassId,
  );
  const safeDuration = Math.min(
    300,
    Math.max(1, Math.round(Number(input.durationMinutes) || 15)),
  );
  const normalizedQuestions = input.questions.map((q, idx) => ({
    ...q,
    questionNumber: idx + 1,
    pointsPerQuestion: Math.max(0.25, Number(q.pointsPerQuestion) || 1),
  }));
  const rewardDefaults = getAssignmentRewardPotential({
    mode: input.mode,
    questions: normalizedQuestions,
    rewardXp: input.rewardXp,
    rewardCoins: input.rewardCoins,
  });

  return {
    id: input.id || `asg-${now}`,
    classId: normalizedClassId,
    title: input.title.trim() || 'Đề kiểm tra mới',
    instructions: input.instructions.trim(),
    mode: input.mode,
    durationMinutes: safeDuration,
    dueDateLabel: 'Mới phát hành hôm nay',
    questions: normalizedQuestions,
    rewardXp: rewardDefaults.maxXp,
    rewardCoins: rewardDefaults.maxCoins,
    createdAt: now,
  };
}
