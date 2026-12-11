import test from 'node:test';
import assert from 'node:assert/strict';
import type { Assignment, ClassRoom, GeneratedExamQuestion, Submission } from '../types';
import {
  ALL_CLASSES_ID,
  buildPublishedAssignment,
  calculateExamReward,
  getAssignmentRewardPotential,
  getAssignmentTargetClassLabel,
  getPendingStudentAssignments,
  getStudentVisibleAssignments,
  isAssignmentVisibleToStudent,
  resolvePublishClassId,
} from './assignments';

const sampleClasses: ClassRoom[] = [
  { id: 'cls-10a1', name: 'Lớp 10A1 - Tiếng Anh', description: '', studentCount: 30, avgScore: 80, toneIndex: 0 },
  { id: 'cls-11b2', name: 'Lớp 11B2 - Tiếng Anh', description: '', studentCount: 28, avgScore: 76, toneIndex: 1 },
];

const sampleQuestion: GeneratedExamQuestion = {
  id: 'q-1',
  subject: 'Tiếng Anh',
  topic: 'Grammar & Tenses',
  level: 'nb',
  type: 'mcq',
  prompt: 'She ___ to school every day.',
  options: { A: 'go', B: 'goes', C: 'going', D: 'gone' },
  answer: 'B',
  createdAt: 1000,
  questionNumber: 5,
  pointsPerQuestion: 2,
  fromBank: true,
};

test('resolvePublishClassId supports all classes, valid class ids, and recovers from stale ids', () => {
  assert.equal(resolvePublishClassId(sampleClasses, ALL_CLASSES_ID), 'all');
  assert.equal(resolvePublishClassId(sampleClasses, 'cls-11b2'), 'cls-11b2');
  assert.equal(resolvePublishClassId(sampleClasses, 'cls-deleted'), 'cls-10a1');
  assert.equal(resolvePublishClassId([], 'cls-deleted'), 'all');
});

test('getStudentVisibleAssignments returns class-matched and all-classes assignments sorted newest first', () => {
  const a1: Assignment = buildPublishedAssignment({
    id: 'asg-old',
    title: 'Đề cũ 10A1',
    requestedClassId: 'cls-10a1',
    classes: sampleClasses,
    mode: 'exam',
    durationMinutes: 15,
    instructions: 'Làm bài',
    questions: [sampleQuestion],
    createdAt: 1000,
  });
  const a2: Assignment = buildPublishedAssignment({
    id: 'asg-other',
    title: 'Đề riêng 11B2',
    requestedClassId: 'cls-11b2',
    classes: sampleClasses,
    mode: 'exam',
    durationMinutes: 15,
    instructions: 'Làm bài',
    questions: [sampleQuestion],
    createdAt: 2000,
  });
  const a3: Assignment = buildPublishedAssignment({
    id: 'asg-all-new',
    title: 'Đề chung toàn trường',
    requestedClassId: ALL_CLASSES_ID,
    classes: sampleClasses,
    mode: 'exam',
    durationMinutes: 20,
    instructions: 'Làm bài',
    questions: [sampleQuestion],
    createdAt: 3000,
  });

  const visible10A1 = getStudentVisibleAssignments([a1, a2, a3], 'cls-10a1');
  assert.deepEqual(
    visible10A1.map((a) => a.id),
    ['asg-all-new', 'asg-old'],
  );

  const visible11B2 = getStudentVisibleAssignments([a1, a2, a3], 'cls-11b2');
  assert.deepEqual(
    visible11B2.map((a) => a.id),
    ['asg-all-new', 'asg-other'],
  );

  assert.equal(isAssignmentVisibleToStudent(a2, 'cls-10a1'), false);
  assert.equal(isAssignmentVisibleToStudent(a3, 'cls-10a1'), true);
});

test('buildPublishedAssignment normalizes title, duration, and sequential question numbers', () => {
  const built = buildPublishedAssignment({
    title: '   ',
    requestedClassId: 'cls-missing',
    classes: sampleClasses,
    mode: 'exam',
    durationMinutes: 0,
    instructions: 'Hướng dẫn',
    questions: [sampleQuestion, { ...sampleQuestion, id: 'q-2', questionNumber: 99 }],
    createdAt: 5000,
  });

  assert.equal(built.title, 'Đề kiểm tra mới');
  assert.equal(built.classId, 'cls-10a1');
  assert.equal(built.durationMinutes, 15);
  assert.deepEqual(
    built.questions.map((q) => q.questionNumber),
    [1, 2],
  );
});

test('getPendingStudentAssignments excludes already submitted exams for the student', () => {
  const a1 = buildPublishedAssignment({
    id: 'asg-1',
    title: 'Bài 1',
    requestedClassId: 'cls-10a1',
    classes: sampleClasses,
    mode: 'exam',
    durationMinutes: 15,
    instructions: '',
    questions: [sampleQuestion],
    createdAt: 1000,
  });
  const a2 = buildPublishedAssignment({
    id: 'asg-2',
    title: 'Bài 2',
    requestedClassId: ALL_CLASSES_ID,
    classes: sampleClasses,
    mode: 'exam',
    durationMinutes: 15,
    instructions: '',
    questions: [sampleQuestion],
    createdAt: 2000,
  });

  const submissions: Submission[] = [
    {
      id: 'sub-1',
      assignmentId: 'asg-1',
      studentId: 'stu-1',
      submittedAt: 1500,
      score: 2,
      maxScore: 2,
      answers: { '1': 'B' },
      details: [],
    },
  ];

  const pendingForStu1 = getPendingStudentAssignments([a1, a2], submissions, 'cls-10a1', 'stu-1');
  assert.deepEqual(
    pendingForStu1.map((a) => a.id),
    ['asg-2'],
  );

  const pendingForStu2 = getPendingStudentAssignments([a1, a2], submissions, 'cls-10a1', 'stu-2');
  assert.deepEqual(
    pendingForStu2.map((a) => a.id),
    ['asg-2', 'asg-1'],
  );
});

test('getAssignmentTargetClassLabel renders friendly Vietnamese labels', () => {
  assert.equal(getAssignmentTargetClassLabel(ALL_CLASSES_ID, sampleClasses), 'Tất cả các lớp');
  assert.equal(getAssignmentTargetClassLabel('cls-10a1', sampleClasses), 'Lớp 10A1 - Tiếng Anh');
  assert.equal(getAssignmentTargetClassLabel('cls-unknown', sampleClasses), 'cls-unknown');
});

test('every exam guarantees positive XP and coins for Vườn Linh Thú and scales with score', () => {
  const exam = buildPublishedAssignment({
    title: 'Kiểm tra 15 phút',
    requestedClassId: ALL_CLASSES_ID,
    classes: sampleClasses,
    mode: 'exam',
    durationMinutes: 15,
    instructions: '',
    questions: Array.from({ length: 6 }, (_, i) => ({ ...sampleQuestion, id: `q-${i}` })),
    rewardXp: 80,
    rewardCoins: 40,
  });

  const potential = getAssignmentRewardPotential(exam);
  assert.equal(potential.maxXp, 80);
  assert.equal(potential.maxCoins, 40);
  assert.ok(potential.minXp >= 15);
  assert.ok(potential.minCoins >= 10);

  const zeroScore = calculateExamReward(exam, 0, 10);
  assert.equal(zeroScore.xp, potential.minXp);
  assert.equal(zeroScore.coins, potential.minCoins);
  assert.equal(zeroScore.accuracyPct, 0);

  const halfScore = calculateExamReward(exam, 5, 10);
  assert.ok(halfScore.xp > zeroScore.xp && halfScore.xp < potential.maxXp);
  assert.ok(halfScore.coins > zeroScore.coins && halfScore.coins < potential.maxCoins);

  const fullScore = calculateExamReward(exam, 10, 10);
  assert.equal(fullScore.xp, 80);
  assert.equal(fullScore.coins, 40);
  assert.equal(fullScore.accuracyPct, 100);
});
