import { useMemo, useState } from 'react';
import {
  ArrowRight,
  Bell,
  CheckCircle2,
  ClipboardCheck,
  Clock,
  Coins,
  FileText,
  Flame,
  Gift,
  HeartPulse,
  Mic,
  ShieldCheck,
  Sparkles,
  Trophy,
  X,
} from 'lucide-react';
import type { AppState, MistakeRecord, StudentTab } from '../types';
import { COMPANION_CATALOG } from '../data/seed';
import { computeSkillRadar, getCompanionStats, SKILL_SHORT_LABELS } from '../lib/engine';
import {
  getAssignmentRewardPotential,
  getPendingStudentAssignments,
  getStudentVisibleAssignments,
} from '../lib/assignments';
import { sfx } from '../lib/audio';
import { CompanionSvg } from './CompanionSvg';
import { SkillRadar } from './SkillRadar';

interface StudentTodayViewProps {
  state: AppState;
  activeStudentId?: string;
  onNavigate: (tab: StudentTab) => void;
  onStartAssignment?: (assignmentId: string) => void;
  onResolveMistake: (mistakeId: string) => void;
  onClaimQuest: (questId: string) => void;
  onClaimChest: () => void;
  onDailyGoalChange: (goal: number) => void;
}

const WEEK_DAYS = ['T2', 'T3', 'T4', 'T5', 'T6', 'T7', 'CN'];

export function StudentTodayView({
  state,
  activeStudentId,
  onNavigate,
  onStartAssignment,
  onResolveMistake,
  onClaimQuest,
  onClaimChest,
  onDailyGoalChange,
}: StudentTodayViewProps) {
  const [clinicOpen, setClinicOpen] = useState(false);
  const [clinicIndex, setClinicIndex] = useState(0);
  const [clinicAnswer, setClinicAnswer] = useState('');
  const [clinicStatus, setClinicStatus] = useState<'idle' | 'correct' | 'wrong'>('idle');

  const radarAxes = useMemo(
    () => computeSkillRadar(state.submissions, state.vocabProgress, state.mistakes),
    [state.submissions, state.vocabProgress, state.mistakes],
  );

  const hasRadarData = useMemo(
    () => radarAxes.some((a) => a.sampleSize > 0),
    [radarAxes],
  );

  const weakestAxis = useMemo(
    () => (hasRadarData ? [...radarAxes].filter((a) => a.sampleSize > 0).sort((a, b) => a.score - b.score)[0] : null),
    [radarAxes, hasRadarData],
  );

  const strongestAxis = useMemo(
    () => (hasRadarData ? [...radarAxes].filter((a) => a.sampleSize > 0).sort((a, b) => b.score - a.score)[0] : null),
    [radarAxes, hasRadarData],
  );

  const hasAnyProgress =
    state.submissions.length > 0 ||
    Object.keys(state.pathProgress).length > 0 ||
    Object.keys(state.vocabProgress).length > 0 ||
    state.totalXp > 0;

  const currentClassName =
    state.classes.find((c) => c.id === state.studentClassId)?.name.split(' - ')[0] || 'Lớp học';

  const unresolvedMistakes = useMemo(
    () => state.mistakes.filter((m) => !m.resolved),
    [state.mistakes],
  );

  const partner = state.companions.find((c) => c.isPartner) || state.companions[0];
  const partnerStats = partner ? getCompanionStats(partner.xp) : getCompanionStats(0);
  const partnerCatalog = partner ? COMPANION_CATALOG[partner.species] : COMPANION_CATALOG.hoalan;

  const xpPct = Math.min(100, Math.round((state.xpToday / Math.max(1, state.dailyGoal)) * 100));
  const ringCircumference = 2 * Math.PI * 34;
  const ringOffset = ringCircumference * (1 - xpPct / 100);

  const allQuestsDone = state.quests.every((q) => q.progress >= q.target);

  const activeMistake: MistakeRecord | undefined = unresolvedMistakes[clinicIndex];

  const handleOpenClinic = () => {
    setClinicIndex(0);
    setClinicAnswer('');
    setClinicStatus('idle');
    setClinicOpen(true);
  };

  const handleCheckClinic = () => {
    if (!activeMistake) return;
    const expected = activeMistake.correctAnswerLabel.replace(/^[A-D]\.\s*/i, '').trim().toLowerCase();
    const typed = clinicAnswer.trim().toLowerCase();
    if (!typed) return;
    if (typed === expected || expected.includes(typed) || typed === activeMistake.correctAnswerLabel.toLowerCase()) {
      sfx.correct();
      setClinicStatus('correct');
      onResolveMistake(activeMistake.id);
    } else {
      sfx.wrong();
      setClinicStatus('wrong');
    }
  };

  const handleMarkReviewed = () => {
    if (!activeMistake) return;
    sfx.correct();
    onResolveMistake(activeMistake.id);
    setClinicAnswer('');
    setClinicStatus('idle');
    setClinicIndex(0);
  };

  const studentId = activeStudentId || 'stu-me';
  const visibleAssignments = useMemo(
    () => getStudentVisibleAssignments(state.assignments, state.studentClassId),
    [state.assignments, state.studentClassId],
  );
  const pendingAssignments = useMemo(
    () =>
      getPendingStudentAssignments(
        state.assignments,
        state.submissions,
        state.studentClassId,
        studentId,
      ),
    [state.assignments, state.submissions, state.studentClassId, studentId],
  );

  const classAnnouncements = state.announcements.filter(
    (a) => !a.classId || a.classId === state.studentClassId,
  );

  const nextSet = state.vocabSets[0];

  return (
    <div className="space-y-6">
      {/* Top Hero Row: Continue Study + Daily XP & Streak */}
      <section className="grid grid-cols-1 gap-5 lg:grid-cols-12">
        <div className="lg:col-span-8 rounded-2xl border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-[#161B22]">
          <div className="flex flex-col gap-5 sm:flex-row sm:items-center sm:justify-between">
            <div className="space-y-2">
              <p className="text-xs font-semibold uppercase tracking-wider text-blue-600 dark:text-blue-400">
                {currentClassName} · Hôm nay học gì
              </p>
              <h1 className="text-2xl font-extrabold tracking-tight text-slate-900 sm:text-3xl dark:text-white">
                {state.streakDays > 0
                  ? `Chào ${state.studentName.split(' ').slice(-2).join(' ')}, sẵn sàng giữ chuỗi ${state.streakDays} ngày?`
                  : `Chào ${state.studentName.split(' ').slice(-2).join(' ')}, sẵn sàng bắt đầu bài học đầu tiên?`}
              </h1>
              <p className="max-w-xl text-sm text-slate-600 dark:text-slate-400">
                Chặng tiếp theo: <strong className="text-slate-900 dark:text-slate-100">{nextSet?.title}</strong> ·{' '}
                {weakestAxis ? (
                  <>
                    Kỹ năng cần ưu tiên:{' '}
                    <strong className="text-amber-700 dark:text-amber-400">
                      {weakestAxis.shortLabel} ({weakestAxis.score}%)
                    </strong>
                  </>
                ) : (
                  <span>Chưa có bài tập hoàn thành · Bắt đầu luyện tập để ghi nhận tiến độ</span>
                )}
              </p>
              <div className="flex flex-wrap items-center gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => onNavigate('path')}
                  className="inline-flex items-center gap-2 rounded-xl bg-blue-600 px-5 py-2.5 text-sm font-bold text-white transition hover:bg-blue-700"
                >
                  Tiếp tục lộ trình
                  <ArrowRight className="h-4 w-4" />
                </button>
                <button
                  type="button"
                  onClick={() => onNavigate('pronunciation')}
                  className="inline-flex items-center gap-2 rounded-xl border border-slate-200 bg-slate-50 px-4 py-2.5 text-sm font-semibold text-slate-800 transition hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800/70 dark:text-slate-100 dark:hover:bg-slate-800"
                >
                  <Mic className="h-4 w-4 text-blue-600 dark:text-blue-400" />
                  Luyện phát âm Lab
                </button>
              </div>
            </div>

            {/* XP Progress Ring */}
            <div className="flex shrink-0 items-center gap-4 border-t border-slate-100 pt-4 sm:border-t-0 sm:border-l sm:pt-0 sm:pl-6 dark:border-slate-800">
              <div className="relative h-24 w-24">
                <svg className="h-24 w-24 -rotate-90" viewBox="0 0 80 80">
                  <circle
                    cx="40"
                    cy="40"
                    r="34"
                    fill="none"
                    strokeWidth="7"
                    className="stroke-slate-100 dark:stroke-slate-800"
                  />
                  <circle
                    cx="40"
                    cy="40"
                    r="34"
                    fill="none"
                    strokeWidth="7"
                    strokeLinecap="round"
                    strokeDasharray={ringCircumference}
                    strokeDashoffset={ringOffset}
                    className="stroke-blue-600 transition-all duration-500 dark:stroke-blue-400"
                  />
                </svg>
                <div className="absolute inset-0 flex flex-col items-center justify-center">
                  <span className="font-mono-num text-lg font-extrabold text-slate-900 dark:text-white">
                    {state.xpToday}
                  </span>
                  <span className="font-mono-num text-[11px] text-slate-500 dark:text-slate-400">
                    /{state.dailyGoal} XP
                  </span>
                </div>
              </div>
              <div className="space-y-1.5">
                <p className="text-xs font-semibold text-slate-500 dark:text-slate-400">Mục tiêu ngày</p>
                <div className="flex items-center gap-1">
                  {[30, 50, 80].map((goal) => (
                    <button
                      key={goal}
                      type="button"
                      onClick={() => onDailyGoalChange(goal)}
                      className={`font-mono-num rounded-md px-2 py-1 text-xs font-bold transition ${
                        state.dailyGoal === goal
                          ? 'bg-slate-900 text-white dark:bg-white dark:text-slate-900'
                          : 'text-slate-600 hover:bg-slate-100 dark:text-slate-400 dark:hover:bg-slate-800'
                      }`}
                    >
                      {goal}
                    </button>
                  ))}
                </div>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Tổng: <span className="font-mono-num font-bold text-slate-800 dark:text-slate-200">{state.totalXp} XP</span>
                </p>
              </div>
            </div>
          </div>

          {/* 7-Day Streak Strip */}
          <div className="mt-6 flex flex-wrap items-center justify-between gap-4 border-t border-slate-100 pt-4 dark:border-slate-800">
            <div className="flex items-center gap-2.5">
              <Flame className="h-5 w-5 text-amber-500" />
              <span className="text-sm font-bold text-slate-900 dark:text-white">
                Chuỗi {state.streakDays} ngày liên tiếp
              </span>
              <span className="text-xs text-slate-500 dark:text-slate-400">
                · Đá đóng băng: <span className="font-mono-num font-semibold">{state.streakFreezes}</span>
              </span>
            </div>
            <div className="flex items-center gap-2">
              {WEEK_DAYS.map((day, i) => {
                const active = state.weekActivity[i];
                return (
                  <div key={day} className="flex flex-col items-center gap-1">
                    <span
                      className={`flex h-7 w-7 items-center justify-center rounded-lg text-xs font-bold ${
                        active
                          ? 'bg-amber-500 text-white'
                          : 'border border-dashed border-slate-300 text-slate-400 dark:border-slate-700 dark:text-slate-500'
                      }`}
                    >
                      {active ? '✓' : '·'}
                    </span>
                    <span className="text-[10px] font-medium text-slate-500 dark:text-slate-400">{day}</span>
                  </div>
                );
              })}
            </div>
          </div>
        </div>

        {/* Companion Mini Stage */}
        <div className="lg:col-span-4 flex flex-col justify-between rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-[#161B22]">
          <div className="flex items-start justify-between">
            <div>
              <p className="text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                Linh thú đồng hành
              </p>
              <h2 className="mt-0.5 text-lg font-extrabold text-slate-900 dark:text-white">
                {partner?.nickname || partnerCatalog.name}
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                {partnerCatalog.stages[partnerStats.stage - 1]} · Cấp <span className="font-mono-num font-bold">{partnerStats.level}</span>
              </p>
            </div>
            <span className="font-mono-num inline-flex items-center gap-1 text-sm font-bold text-amber-600 dark:text-amber-400">
              <Coins className="h-4 w-4" />
              {state.coins}
            </span>
          </div>

          <div className="my-2 flex items-center justify-center">
            {partner && (
              <CompanionSvg
                species={partner.species}
                stage={partnerStats.stage}
                accessory={state.equippedAccessory}
                shiny={partner.shiny}
                size={128}
                className="animate-float-slow"
              />
            )}
          </div>

          <div className="space-y-2">
            <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
              <span>Tiến độ cấp tiếp theo</span>
              <span className="font-mono-num font-semibold text-slate-700 dark:text-slate-300">
                {partnerStats.currentLevelXp}/{partnerStats.nextLevelXp} XP
              </span>
            </div>
            <div className="h-2 overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
              <div
                className="h-full rounded-full bg-amber-500 transition-all duration-500"
                style={{ width: `${partnerStats.progressPct}%` }}
              />
            </div>
            <button
              type="button"
              onClick={() => onNavigate('companion')}
              className="mt-1 w-full rounded-xl border border-slate-200 py-2 text-xs font-bold text-slate-800 transition hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
            >
              Thăm Vườn Linh Thú & Lò Ấp Trứng
            </button>
          </div>
        </div>
      </section>

      {/* Pending Teacher-Published Exams Callout */}
      {pendingAssignments.length > 0 && (
        <section
          aria-label="Bài kiểm tra chờ làm"
          className="rounded-2xl border border-blue-200 bg-white p-5 dark:border-blue-900/60 dark:bg-[#161B22]"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2.5">
              <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-blue-600 text-white">
                <ClipboardCheck className="h-5 w-5" />
              </div>
              <div>
                <h2 className="text-base font-extrabold text-slate-900 dark:text-white">
                  Bài kiểm tra giáo viên giao ({pendingAssignments.length} bài chưa làm)
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Bấm vào làm ngay để hệ thống chấm điểm tự động và cập nhật Bản đồ Tri thức.
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('assignments')}
              className="text-xs font-bold text-blue-600 hover:underline dark:text-blue-400"
            >
              Xem tất cả ({visibleAssignments.length}) →
            </button>
          </div>

          <div className="mt-4 grid grid-cols-1 gap-3 md:grid-cols-2 lg:grid-cols-3">
            {pendingAssignments.slice(0, 3).map((asg) => {
              const rewardPot = getAssignmentRewardPotential(asg);
              return (
                <div
                  key={asg.id}
                  className="flex flex-col justify-between rounded-xl border border-slate-200 bg-slate-50/70 p-4 dark:border-slate-800 dark:bg-slate-900/50"
                >
                  <div>
                    <p className="text-[11px] font-bold uppercase tracking-wider text-blue-600 dark:text-blue-400">
                      {asg.dueDateLabel}
                    </p>
                    <h3 className="mt-1 line-clamp-2 text-sm font-extrabold text-slate-900 dark:text-white">
                      {asg.title}
                    </h3>
                    <div className="mt-2 flex flex-wrap items-center gap-3 text-xs font-semibold text-slate-500 dark:text-slate-400">
                      <span className="inline-flex items-center gap-1">
                        <FileText className="h-3.5 w-3.5" />
                        <span className="font-mono-num">{asg.questions.length}</span> câu
                      </span>
                      <span className="inline-flex items-center gap-1">
                        <Clock className="h-3.5 w-3.5" />
                        <span className="font-mono-num">{asg.durationMinutes}</span> phút
                      </span>
                    </div>
                    <p className="mt-2 inline-flex items-center gap-1.5 text-[11px] font-bold text-amber-700 dark:text-amber-400">
                      <Sparkles className="h-3.5 w-3.5 text-blue-500" />
                      Thưởng Linh thú: đến +{rewardPot.maxXp} XP · +{rewardPot.maxCoins} xu
                    </p>
                  </div>
                  <button
                    type="button"
                    aria-label={`Vào làm bài ${asg.title}`}
                    onClick={() => {
                      sfx.pop();
                      if (onStartAssignment) {
                        onStartAssignment(asg.id);
                      } else {
                        onNavigate('assignments');
                      }
                    }}
                    className="mt-3 inline-flex w-full items-center justify-center gap-1.5 rounded-xl bg-blue-600 px-3.5 py-2 text-xs font-bold text-white transition hover:bg-blue-700"
                  >
                    Vào làm bài
                    <ArrowRight className="h-3.5 w-3.5" />
                  </button>
                </div>
              );
            })}
          </div>
        </section>
      )}

      {/* Signature Row: 5-Axis Knowledge Radar + Mistake Clinic ("Trạm Cấp Cứu Lỗi Sai") */}
      <section className="grid grid-cols-1 gap-5 lg:grid-cols-12">
        {/* 5-Axis Radar */}
        <div className="lg:col-span-5 rounded-2xl border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-[#161B22]">
          <div className="flex items-center justify-between">
            <div>
              <h2 className="text-base font-extrabold text-slate-900 dark:text-white">
                Bản đồ Tri thức 5 Kỹ năng
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Cập nhật tự động từ bài tập, sổ từ và lỗi sai
              </p>
            </div>
            <Sparkles className="h-4 w-4 text-blue-600 dark:text-blue-400" />
          </div>

          <div className="mt-2">
            <SkillRadar axes={radarAxes} onSelectTopic={() => onNavigate('assignments')} />
          </div>

          <div className="mt-2 flex items-center justify-between border-t border-slate-100 pt-3 text-xs dark:border-slate-800">
            {hasRadarData ? (
              <>
                <span className="text-slate-600 dark:text-slate-400">
                  Mạnh nhất:{' '}
                  <strong className="text-emerald-700 dark:text-emerald-400">
                    {strongestAxis?.shortLabel}
                  </strong>
                </span>
                <span className="text-slate-600 dark:text-slate-400">
                  Cần củng cố:{' '}
                  <strong className="text-amber-700 dark:text-amber-400">
                    {weakestAxis?.shortLabel}
                  </strong>
                </span>
              </>
            ) : (
              <span className="text-slate-500 dark:text-slate-400">
                Chưa có bài tập hoàn thành — hoàn thành bài học hoặc đề kiểm tra để cập nhật năng lực.
              </span>
            )}
          </div>
        </div>

        {/* Mistake Clinic */}
        <div className="lg:col-span-7 flex flex-col justify-between rounded-2xl border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-[#161B22]">
          <div>
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-rose-50 text-rose-600 dark:bg-rose-950/60 dark:text-rose-400">
                  <HeartPulse className="h-5 w-5" />
                </div>
                <div>
                  <h2 className="text-base font-extrabold text-slate-900 dark:text-white">
                    Trạm Cấp Cứu Lỗi Sai
                  </h2>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    Tự động gom câu hỏi & từ vựng hay nhầm để chữa dứt điểm
                  </p>
                </div>
              </div>
              <button
                type="button"
                disabled={unresolvedMistakes.length === 0}
                onClick={handleOpenClinic}
                className="inline-flex items-center gap-1.5 rounded-xl bg-rose-600 px-4 py-2 text-xs font-bold text-white transition hover:bg-rose-700 disabled:cursor-not-allowed disabled:opacity-40"
              >
                Chữa lỗi ngay ({unresolvedMistakes.length})
              </button>
            </div>

            {unresolvedMistakes.length === 0 ? (
              <div
                className={`mt-6 flex flex-col items-center justify-center rounded-xl border border-dashed px-4 py-8 text-center ${
                  hasAnyProgress
                    ? 'border-emerald-200 bg-emerald-50/40 dark:border-emerald-900/50 dark:bg-emerald-950/20'
                    : 'border-slate-200 bg-slate-50/60 dark:border-slate-700 dark:bg-slate-900/40'
                }`}
              >
                <ShieldCheck
                  className={`h-8 w-8 ${
                    hasAnyProgress
                      ? 'text-emerald-600 dark:text-emerald-400'
                      : 'text-slate-400 dark:text-slate-500'
                  }`}
                />
                <p
                  className={`mt-2 text-sm font-bold ${
                    hasAnyProgress
                      ? 'text-emerald-900 dark:text-emerald-200'
                      : 'text-slate-800 dark:text-slate-200'
                  }`}
                >
                  {hasAnyProgress ? 'Sạch bóng lỗi sai!' : 'Chưa có lỗi sai nào'}
                </p>
                <p
                  className={`mt-1 text-xs ${
                    hasAnyProgress
                      ? 'text-emerald-700 dark:text-emerald-400'
                      : 'text-slate-500 dark:text-slate-400'
                  }`}
                >
                  {hasAnyProgress
                    ? 'Bạn đã xử lý hết các lỗ hổng gần đây. Hãy thử sức tại Đấu trường lớp hoặc Bài tập mới.'
                    : 'Bắt đầu làm bài tập hoặc đề kiểm tra — các câu làm sai sẽ tự động tổng hợp tại đây để bạn ôn lại.'}
                </p>
              </div>
            ) : (
              <div className="mt-5 divide-y divide-slate-100 dark:divide-slate-800">
                {unresolvedMistakes.slice(0, 4).map((m) => (
                  <div key={m.id} className="flex items-start justify-between gap-4 py-3 first:pt-0 last:pb-0">
                    <div className="min-w-0 space-y-1">
                      <p className="text-xs font-semibold text-slate-500 dark:text-slate-400">
                        {SKILL_SHORT_LABELS[m.topic] || m.topic} · Sai <span className="font-mono-num text-rose-600 dark:text-rose-400">{m.wrongCount}</span> lần
                      </p>
                      <p className="text-sm font-medium text-slate-800 dark:text-slate-200 line-clamp-2">
                        {m.prompt}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        const idx = unresolvedMistakes.findIndex((item) => item.id === m.id);
                        setClinicIndex(Math.max(0, idx));
                        setClinicAnswer('');
                        setClinicStatus('idle');
                        setClinicOpen(true);
                      }}
                      className="shrink-0 text-xs font-bold text-blue-600 hover:underline dark:text-blue-400"
                    >
                      Ôn lại
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Quick Jump Links */}
          <div className="mt-5 flex flex-wrap items-center gap-4 border-t border-slate-100 pt-4 text-xs font-semibold dark:border-slate-800">
            <button
              type="button"
              onClick={() => onNavigate('assignments')}
              className="text-slate-700 hover:text-blue-600 dark:text-slate-300 dark:hover:text-blue-400"
            >
              Bài kiểm tra ({visibleAssignments.length}) →
            </button>
            <button
              type="button"
              onClick={() => onNavigate('arena')}
              className="text-slate-700 hover:text-blue-600 dark:text-slate-300 dark:hover:text-blue-400"
            >
              Đấu trường tốc độ →
            </button>
            <button
              type="button"
              onClick={() => onNavigate('games')}
              className="text-blue-600 hover:underline dark:text-blue-400"
            >
              Games: Thủ Thành Tri Thức →
            </button>
            <button
              type="button"
              onClick={() => onNavigate('stories')}
              className="text-slate-700 hover:text-blue-600 dark:text-slate-300 dark:hover:text-blue-400"
            >
              Truyện đọc tương tác →
            </button>
          </div>
        </div>
      </section>

      {/* Bottom Row: Daily Quests + Class Announcements */}
      <section className="grid grid-cols-1 gap-5 lg:grid-cols-12">
        <div className="lg:col-span-7 rounded-2xl border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-[#161B22]">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Trophy className="h-4 w-4 text-amber-500" />
              <h2 className="text-base font-extrabold text-slate-900 dark:text-white">
                Nhiệm vụ hằng ngày
              </h2>
            </div>
            <button
              type="button"
              disabled={!allQuestsDone || state.chestClaimed}
              onClick={() => {
                sfx.complete();
                onClaimChest();
              }}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-bold transition ${
                state.chestClaimed
                  ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-400'
                  : allQuestsDone
                    ? 'bg-amber-500 text-white hover:bg-amber-600'
                    : 'border border-slate-200 text-slate-400 dark:border-slate-700 dark:text-slate-500'
              }`}
            >
              <Gift className="h-3.5 w-3.5" />
              {state.chestClaimed ? 'Đã mở rương +50 xu' : 'Mở rương (+50 xu)'}
            </button>
          </div>

          <div className="mt-4 divide-y divide-slate-100 dark:divide-slate-800">
            {state.quests.map((q) => {
              const pct = Math.min(100, Math.round((q.progress / Math.max(1, q.target)) * 100));
              const done = q.progress >= q.target;
              return (
                <div key={q.id} className="flex flex-col gap-2 py-3.5 first:pt-0 last:pb-0 sm:flex-row sm:items-center sm:justify-between">
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center justify-between gap-2">
                      <p className="text-sm font-bold text-slate-900 dark:text-slate-100">{q.title}</p>
                      <span className="font-mono-num text-xs font-semibold text-slate-500 dark:text-slate-400">
                        {Math.min(q.progress, q.target)}/{q.target}
                      </span>
                    </div>
                    <p className="text-xs text-slate-500 dark:text-slate-400">{q.description}</p>
                    <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
                      <div
                        className={`h-full rounded-full transition-all ${done ? 'bg-emerald-500' : 'bg-blue-600 dark:bg-blue-400'}`}
                        style={{ width: `${pct}%` }}
                      />
                    </div>
                  </div>
                  <div className="shrink-0 sm:pl-4">
                    {q.claimed ? (
                      <span className="inline-flex items-center gap-1 text-xs font-bold text-emerald-600 dark:text-emerald-400">
                        <CheckCircle2 className="h-4 w-4" />
                        Đã nhận
                      </span>
                    ) : done ? (
                      <button
                        type="button"
                        onClick={() => {
                          sfx.correct();
                          onClaimQuest(q.id);
                        }}
                        className="rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-bold text-white hover:bg-emerald-700"
                      >
                        Nhận +{q.rewardCoins} xu
                      </button>
                    ) : (
                      <span className="font-mono-num text-xs font-semibold text-amber-600 dark:text-amber-400">
                        +{q.rewardCoins} xu
                      </span>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        {/* Announcements */}
        <div className="lg:col-span-5 rounded-2xl border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-[#161B22]">
          <div className="flex items-center gap-2">
            <Bell className="h-4 w-4 text-blue-600 dark:text-blue-400" />
            <h2 className="text-base font-extrabold text-slate-900 dark:text-white">
              Bảng tin giáo viên
            </h2>
          </div>

          <div className="mt-4 divide-y divide-slate-100 dark:divide-slate-800">
            {classAnnouncements.map((ann) => (
              <article key={ann.id} className="py-3 first:pt-0 last:pb-0">
                <p className="text-xs font-semibold text-blue-600 dark:text-blue-400">
                  {ann.pinned ? 'Ghim đầu bảng' : 'Thông báo mới'}
                </p>
                <h3 className="mt-0.5 text-sm font-bold text-slate-900 dark:text-slate-100">
                  {ann.title}
                </h3>
                <p className="mt-1 text-xs leading-relaxed text-slate-600 dark:text-slate-400">
                  {ann.body}
                </p>
              </article>
            ))}
          </div>
        </div>
      </section>

      {/* Mistake Clinic Remediation Modal */}
      {clinicOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-xs"
          role="dialog"
          aria-modal="true"
          aria-label="Trạm Cấp Cứu Lỗi Sai"
        >
          <div className="w-full max-w-lg rounded-2xl border border-slate-200 bg-white p-6 shadow-2xl dark:border-slate-700 dark:bg-[#161B22]">
            <div className="flex items-center justify-between border-b border-slate-100 pb-4 dark:border-slate-800">
              <div>
                <p className="text-xs font-semibold uppercase tracking-wider text-rose-600 dark:text-rose-400">
                  Trạm Cấp Cứu Lỗi Sai
                </p>
                <h3 className="text-lg font-extrabold text-slate-900 dark:text-white">
                  {activeMistake ? `Còn ${unresolvedMistakes.length} lỗi cần chữa` : 'Hoàn thành chữa lỗi!'}
                </h3>
              </div>
              <button
                type="button"
                aria-label="Đóng trạm chữa lỗi"
                onClick={() => setClinicOpen(false)}
                className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            {!activeMistake ? (
              <div className="py-8 text-center">
                <CheckCircle2 className="mx-auto h-12 w-12 text-emerald-500" />
                <p className="mt-3 text-base font-bold text-slate-900 dark:text-white">
                  Tuyệt vời! Bạn đã xử lý hết lỗi sai tồn đọng.
                </p>
                <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
                  Điểm bản đồ tri thức của bạn vừa được cộng thêm và nhiệm vụ ngày đã cập nhật.
                </p>
                <button
                  type="button"
                  onClick={() => setClinicOpen(false)}
                  className="mt-5 rounded-xl bg-blue-600 px-5 py-2.5 text-sm font-bold text-white hover:bg-blue-700"
                >
                  Quay lại trang chủ
                </button>
              </div>
            ) : (
              <div className="mt-4 space-y-4">
                <p className="text-xs font-semibold text-slate-500 dark:text-slate-400">
                  Chuyên đề: {SKILL_SHORT_LABELS[activeMistake.topic] || activeMistake.topic}
                </p>
                <div className="rounded-xl bg-slate-50 p-4 text-sm font-semibold leading-relaxed text-slate-900 dark:bg-slate-900/70 dark:text-slate-100">
                  {activeMistake.prompt}
                </div>

                <div>
                  <label
                    htmlFor="clinic-answer-input"
                    className="block text-xs font-semibold text-slate-600 dark:text-slate-300"
                  >
                    Nhập lại đáp án đúng (hoặc bấm xem giải thích để xác nhận đã hiểu)
                  </label>
                  <div className="mt-1.5 flex gap-2">
                    <input
                      id="clinic-answer-input"
                      type="text"
                      value={clinicAnswer}
                      onChange={(e) => {
                        setClinicAnswer(e.target.value);
                        setClinicStatus('idle');
                      }}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') handleCheckClinic();
                      }}
                      placeholder="Gõ đáp án tiếng Anh..."
                      className="flex-1 rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-sm text-slate-900 focus:border-blue-500 focus:outline-hidden dark:border-slate-700 dark:bg-slate-900 dark:text-white"
                    />
                    <button
                      type="button"
                      onClick={handleCheckClinic}
                      className="rounded-xl bg-blue-600 px-4 py-2 text-sm font-bold text-white hover:bg-blue-700"
                    >
                      Kiểm tra
                    </button>
                  </div>
                </div>

                {clinicStatus === 'wrong' && (
                  <p className="text-xs font-semibold text-rose-600 dark:text-rose-400">
                    Chưa khớp hẳn. Gợi ý đáp án đúng: <strong>{activeMistake.correctAnswerLabel}</strong>
                  </p>
                )}

                <div className="rounded-xl border border-slate-200 p-3.5 text-xs dark:border-slate-700">
                  <p className="font-bold text-slate-900 dark:text-white">
                    Đáp án chuẩn: <span className="text-emerald-700 dark:text-emerald-400">{activeMistake.correctAnswerLabel}</span>
                  </p>
                  {activeMistake.explanation && (
                    <p className="mt-1 leading-relaxed text-slate-600 dark:text-slate-400">
                      {activeMistake.explanation}
                    </p>
                  )}
                </div>

                <div className="flex items-center justify-between pt-2">
                  <button
                    type="button"
                    onClick={() => {
                      setClinicAnswer('');
                      setClinicStatus('idle');
                      setClinicIndex((i) => (i + 1) % unresolvedMistakes.length);
                    }}
                    className="text-xs font-semibold text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-200"
                  >
                    Xem lỗi khác
                  </button>
                  <button
                    type="button"
                    onClick={handleMarkReviewed}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-4 py-2 text-xs font-bold text-white hover:bg-emerald-700"
                  >
                    <CheckCircle2 className="h-4 w-4" />
                    Đã hiểu & Chữa xong (+15 XP)
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
