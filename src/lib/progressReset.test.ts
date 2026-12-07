import assert from 'node:assert/strict';
import test from 'node:test';
import { createInitialState } from '../data/seed';
import { resetStudentProgressState } from './progressReset';

test('createInitialState starts with zero completed exercises, exams, XP, streaks, and mistakes', () => {
  const fresh = createInitialState();
  assert.equal(fresh.xpToday, 0);
  assert.equal(fresh.totalXp, 0);
  assert.equal(fresh.coins, 0);
  assert.equal(fresh.streakDays, 0);
  assert.deepEqual(fresh.weekActivity, [false, false, false, false, false, false, false]);
  assert.equal(fresh.submissions.length, 0);
  assert.equal(Object.keys(fresh.pathProgress).length, 0);
  assert.equal(Object.keys(fresh.vocabProgress).length, 0);
  assert.equal(Object.keys(fresh.storiesRead).length, 0);
  assert.equal(fresh.mistakes.length, 0);
  assert.equal(fresh.pronunciationCompleted, 0);
  assert.equal(fresh.savedWordIds.length, 0);
  assert.equal(fresh.chestClaimed, false);
  assert.equal(fresh.companions.length, 1);
  assert.equal(fresh.companions[0].xp, 0);
  assert.equal(fresh.activeEgg?.progressXp, 0);
  for (const q of fresh.quests) {
    assert.equal(q.progress, 0);
    assert.equal(q.claimed, false);
  }
  for (const stu of fresh.students) {
    assert.equal(stu.weeklyXp, 0);
    assert.equal(stu.streak, 0);
    assert.equal(stu.avgScore, 0);
    assert.equal(stu.companionStage, 1);
  }
  for (const cls of fresh.classes) {
    assert.equal(cls.avgScore, 0);
  }
});

test('resetStudentProgressState wipes all student actions while preserving accounts, passwords, classes, and exams', () => {
  const base = createInitialState();
  const dirty = {
    ...base,
    xpToday: 45,
    totalXp: 320,
    coins: 150,
    streakDays: 8,
    weekActivity: [true, true, true, false, true, true, true],
    streakFreezes: 2,
    pronunciationCompleted: 5,
    savedWordIds: ['w-con'],
    chestClaimed: true,
    pathProgress: {
      'vs-study:0': { key: 'vs-study:0', stars: 3, bestAcc: 100, plays: 2 },
    },
    vocabProgress: {
      'w-con': { wordId: 'w-con', box: 4, correctCount: 5, wrongCount: 0, dueAt: 1, lastAt: 1 },
    },
    storiesRead: { 'st-bookclub': { best: 2, total: 2 } },
    submissions: [
      {
        id: 'sub-1',
        assignmentId: base.assignments[0].id,
        studentId: 'stu-custom',
        submittedAt: 1000,
        score: 8.5,
        maxScore: 10,
        answers: {},
        details: [],
      },
    ],
    mistakes: [
      {
        id: 'm-1',
        kind: 'question' as const,
        refId: 'q1',
        topic: 'Grammar & Tenses',
        prompt: 'Test?',
        correctAnswerLabel: 'A. goes',
        wrongCount: 2,
        resolved: false,
        lastMissedAt: 1000,
      },
    ],
    quests: base.quests.map((q) => ({ ...q, progress: q.target, claimed: true })),
    students: [
      {
        id: 'stu-custom',
        name: 'Nguyễn Thảo Linh',
        username: 'thaolinh10a1',
        classId: 'cls-10a1',
        weeklyXp: 400,
        streak: 12,
        avgScore: 9.5,
        companionSpecies: 'mochac' as const,
        companionStage: 3,
        weakTopic: 'Reading Comprehension',
        passwordSalt: 'salt123',
        passwordHash: 'hash123',
        accessKey: 'a'.repeat(64),
        issuedPassword: 'linh2026',
      },
    ],
    teacherAccount: {
      name: 'Cô Lan Anh',
      username: 'giaovien',
      passwordSalt: 'tsalt',
      passwordHash: 'thash',
      createdAt: 123,
    },
  };

  const clean = resetStudentProgressState(dirty, 999_000);

  // Student progress completely reset
  assert.equal(clean.xpToday, 0);
  assert.equal(clean.totalXp, 0);
  assert.equal(clean.coins, 0);
  assert.equal(clean.streakDays, 0);
  assert.deepEqual(clean.weekActivity, [false, false, false, false, false, false, false]);
  assert.equal(clean.submissions.length, 0);
  assert.equal(Object.keys(clean.pathProgress).length, 0);
  assert.equal(Object.keys(clean.vocabProgress).length, 0);
  assert.equal(Object.keys(clean.storiesRead).length, 0);
  assert.equal(clean.mistakes.length, 0);
  assert.equal(clean.pronunciationCompleted, 0);
  assert.equal(clean.savedWordIds.length, 0);
  assert.equal(clean.chestClaimed, false);
  assert.equal(clean.companions[0].xp, 0);
  assert.equal(clean.activeEgg?.progressXp, 0);
  for (const q of clean.quests) {
    assert.equal(q.progress, 0);
    assert.equal(q.claimed, false);
  }

  // Student account credentials & teacher data strictly preserved
  assert.equal(clean.students.length, 1);
  assert.equal(clean.students[0].username, 'thaolinh10a1');
  assert.equal(clean.students[0].issuedPassword, 'linh2026');
  assert.equal(clean.students[0].passwordHash, 'hash123');
  assert.equal(clean.students[0].accessKey, 'a'.repeat(64));
  assert.equal(clean.students[0].weeklyXp, 0);
  assert.equal(clean.students[0].streak, 0);
  assert.equal(clean.students[0].avgScore, 0);
  assert.equal(clean.students[0].companionStage, 1);
  assert.equal(clean.teacherAccount?.username, 'giaovien');
  assert.equal(clean.assignments.length, dirty.assignments.length);
  assert.equal(clean.questionBank.length, dirty.questionBank.length);
  assert.equal(clean.classes.length, dirty.classes.length);
  assert.equal(clean.classes[0].avgScore, 0);
});
