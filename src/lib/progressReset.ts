import type { AppState } from '../types';
import { SEED_QUESTS } from '../data/seed';

/**
 * Pure helper that resets all student learning progress, exam submissions,
 * vocabulary mastery, path completions, stories read, mistakes, quests, XP,
 * streaks, coins, and per-student/class score statistics back to a completely
 * fresh zero state while strictly preserving teacher-managed accounts,
 * passwords, classes, question bank, vocabulary sets, assignments, and notices.
 */
export function resetStudentProgressState(prev: AppState, nowMs: number = Date.now()): AppState {
  const resetStudents = prev.students.map((stu) => ({
    ...stu,
    weeklyXp: 0,
    streak: 0,
    avgScore: 0,
    companionStage: 1,
  }));

  const resetClasses = prev.classes.map((cls) => ({
    ...cls,
    studentCount: resetStudents.filter((s) => s.classId === cls.id).length,
    avgScore: 0,
  }));

  const resetQuests = (prev.quests.length > 0 ? prev.quests : SEED_QUESTS).map((q) => ({
    ...q,
    progress: 0,
    claimed: false,
  }));

  return {
    ...prev,
    xpToday: 0,
    totalXp: 0,
    coins: 0,
    streakDays: 0,
    weekActivity: [false, false, false, false, false, false, false],
    streakFreezes: 0,
    classes: resetClasses,
    students: resetStudents,
    submissions: [],
    vocabProgress: {},
    pathProgress: {},
    storiesRead: {},
    mistakes: [],
    quests: resetQuests,
    chestClaimed: false,
    companions: [
      {
        id: 'comp-starter',
        species: 'hoalan',
        nickname: 'Bé Lửa Nhỏ',
        xp: 0,
        isPartner: true,
        hatchedAt: nowMs,
      },
    ],
    activeEgg: {
      id: 'egg-initial',
      tier: 'bronze',
      needXp: 60,
      progressXp: 0,
      status: 'incubating',
    },
    ownedShopIds: ['hab-meadow'],
    equippedAccessory: null,
    equippedHabitat: 'hab-meadow',
    pronunciationCompleted: 0,
    savedWordIds: [],
  };
}
