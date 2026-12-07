import assert from 'node:assert/strict';
import test from 'node:test';
import { SEED_QUESTION_BANK } from '../data/seed';
import {
  advanceEggProgress,
  computeSkillRadar,
  evaluateMatrixCapacity,
  foldVietnamese,
  formatCorrectAnswer,
  generateExamFromMatrix,
  getCompanionStats,
  gradeSubmission,
  scorePronunciation,
  updateVocabBox,
} from './engine';
import type { ExamMatrixRow, GeneratedExamQuestion } from '../types';

test('foldVietnamese removes Vietnamese diacritics and normalizes đ/Đ', () => {
  assert.equal(foldVietnamese('Đọc hiểu Tiếng Anh Lớp 10'), 'doc hieu tieng anh lop 10');
  assert.equal(foldVietnamese('  Cụm từ   & Thành ngữ  '), 'cum tu & thanh ngu');
});

test('gradeSubmission scores MCQ and GD&ĐT 2025 TF4 partial credit accurately', () => {
  const questions: GeneratedExamQuestion[] = [
    {
      id: 'q1',
      subject: 'Tiếng Anh',
      topic: 'Grammar & Tenses',
      level: 'nb',
      type: 'mcq',
      prompt: 'She ___ to school.',
      options: { A: 'goes', B: 'go', C: 'going', D: 'gone' },
      answer: 'A',
      createdAt: 1,
      questionNumber: 1,
      pointsPerQuestion: 2,
      fromBank: true,
    },
    {
      id: 'q2',
      subject: 'Tiếng Anh',
      topic: 'Reading Comprehension',
      level: 'vd',
      type: 'tf4',
      prompt: 'Decide T/F',
      statements: { a: 'a', b: 'b', c: 'c', d: 'd' },
      answer: { a: true, b: false, c: true, d: false },
      createdAt: 1,
      questionNumber: 2,
      pointsPerQuestion: 2,
      fromBank: true,
    },
    {
      id: 'q3',
      subject: 'Tiếng Anh',
      topic: 'Grammar & Tenses',
      level: 'th',
      type: 'tf4',
      prompt: 'Decide T/F 2',
      statements: { a: 'a', b: 'b', c: 'c', d: 'd' },
      answer: { a: true, b: true, c: false, d: false },
      createdAt: 1,
      questionNumber: 3,
      pointsPerQuestion: 4,
      fromBank: true,
    },
  ];

  // Q1 correct (2 pts), Q2 3/4 correct (50% of 2 = 1 pt), Q3 2/4 correct (25% of 4 = 1 pt)
  const result = gradeSubmission(questions, {
    '1': 'A',
    '2': { a: true, b: false, c: true, d: true },
    '3': { a: true, b: true, c: true, d: true },
  });

  assert.equal(result.maxScore, 8);
  assert.equal(result.score, 4);
  assert.equal(result.details[0].correct, true);
  assert.equal(result.details[1].earned, 1);
  assert.equal(result.details[1].correct, false);
  assert.equal(result.details[2].earned, 1);
  assert.equal(result.missedQuestions.length, 2);

  // Verify 1/4 correct = 10% and 4/4 = 100%
  const edge = gradeSubmission([questions[1], questions[2]], {
    '2': { a: true, b: true, c: false, d: true }, // 1/4 -> 0.1 * 2 = 0.2
    '3': { a: true, b: true, c: false, d: false }, // 4/4 -> 4
  });
  assert.equal(edge.score, 4.2);
  assert.equal(edge.missedQuestions.length, 1);
});

test('generateExamFromMatrix preserves exact correct answer text after option shuffle and avoids duplicates', () => {
  const matrix: ExamMatrixRow[] = [
    { id: 'r1', topic: 'Grammar & Tenses', level: 'nb', type: 'mcq', count: 3, pointsPerQuestion: 1 },
    { id: 'r2', topic: 'Vocabulary & Collocations', level: 'th', type: 'mcq', count: 2, pointsPerQuestion: 1.5 },
    { id: 'r3', topic: 'Reading Comprehension', level: 'vd', type: 'tf4', count: 1, pointsPerQuestion: 2 },
  ];

  let seed = 42;
  const rng = () => {
    seed = (seed * 1664525 + 1013904223) % 4294967296;
    return seed / 4294967296;
  };

  const exam = generateExamFromMatrix(SEED_QUESTION_BANK, matrix, rng);
  assert.equal(exam.questions.length, 6);
  assert.equal(exam.fromBankCount, 6);
  assert.equal(exam.fallbackCount, 0);
  assert.equal(exam.totalPoints, 8);

  const ids = new Set(exam.questions.map((q) => q.id));
  assert.equal(ids.size, 6);

  for (const q of exam.questions) {
    if (q.type === 'mcq' && q.options && typeof q.answer === 'string') {
      const original = SEED_QUESTION_BANK.find((b) => b.id === q.id);
      assert.ok(original && original.options && typeof original.answer === 'string');
      assert.equal(q.options[q.answer], original.options[original.answer]);
    }
  }
});

test('evaluateMatrixCapacity flags shortages when requesting more questions than bank capacity', () => {
  const cap = evaluateMatrixCapacity(SEED_QUESTION_BANK, [
    { id: 'x1', topic: 'Grammar & Tenses', level: 'nb', type: 'mcq', count: 2, pointsPerQuestion: 1 },
    { id: 'x2', topic: 'Reading Comprehension', level: 'vdc', type: 'tf4', count: 5, pointsPerQuestion: 2 },
  ]);
  assert.equal(cap.totalQuestions, 7);
  assert.equal(cap.totalPoints, 12);
  assert.equal(cap.rows[0].shortageOne, 0);
  assert.ok(cap.rows[1].shortageOne > 0);
});

test('generateExamFromMatrix strictly pulls only matching topic questions and never mixes other topics', () => {
  const customBank = [
    ...SEED_QUESTION_BANK,
    {
      id: 'q-u1-1',
      subject: 'Tiếng Anh',
      topic: 'Unit 1: Family Life',
      level: 'nb' as const,
      type: 'mcq' as const,
      prompt: 'My mother usually ___ dinner for the family.',
      options: { A: 'prepares', B: 'prepare', C: 'preparing', D: 'prepared' },
      answer: 'A' as const,
      createdAt: 1,
    },
    {
      id: 'q-u1-2',
      subject: 'Tiếng Anh',
      topic: 'Unit 1: Family Life',
      level: 'th' as const,
      type: 'mcq' as const,
      prompt: 'Sharing household chores strengthens family ___.',
      options: { A: 'bonds', B: 'bricks', C: 'bags', D: 'bells' },
      answer: 'A' as const,
      createdAt: 2,
    },
  ];

  // Request 4 MCQ questions strictly from 'Unit 1: Family Life' (only 2 exist in bank)
  const exam = generateExamFromMatrix(
    customBank,
    [
      { id: 'u1-r1', topic: 'Unit 1: Family Life', level: 'nb', type: 'mcq', count: 4, pointsPerQuestion: 2 },
    ],
    () => 0.3,
    { filterTopic: 'Unit 1: Family Life' },
  );

  // Must return ONLY the 2 questions from 'Unit 1: Family Life' — never pull from Grammar/Vocab!
  assert.equal(exam.questions.length, 2);
  assert.equal(exam.fallbackCount, 0);
  assert.equal(exam.shortages.length, 1);
  assert.equal(exam.shortages[0].requested, 4);
  assert.equal(exam.shortages[0].picked, 2);
  for (const q of exam.questions) {
    assert.equal(q.topic, 'Unit 1: Family Life');
  }
});

test('updateVocabBox advances box on correct and resets to box 1 on wrong', () => {
  const now = 1_700_000_000_000;
  const first = updateVocabBox(undefined, 'w-1', true, now);
  assert.equal(first.box, 1);
  assert.equal(first.correctCount, 1);

  const second = updateVocabBox(first, 'w-1', true, now);
  assert.equal(second.box, 2);

  const missed = updateVocabBox(second, 'w-1', false, now);
  assert.equal(missed.box, 1);
  assert.equal(missed.wrongCount, 1);
});

test('scorePronunciation evaluates single words and sentences with high precision', () => {
  const exactWord = scorePronunciation('convenient', 'convenient');
  assert.equal(exactWord.score, 100);
  assert.deepEqual(exactWord.marks, [true]);

  const partialSentence = scorePronunciation(
    'Consistent practice beats cramming',
    'Consistent practice cramming',
  );
  assert.ok(partialSentence.score >= 70 && partialSentence.score < 90);
  assert.deepEqual(partialSentence.marks, [true, true, false, true]);

  const emptyHeard = scorePronunciation('ecotourism', '');
  assert.equal(emptyHeard.score, 0);
});

test('companion stats, egg progression, radar scores and answer formatter behave deterministically', () => {
  const s1 = getCompanionStats(0);
  assert.equal(s1.level, 1);
  assert.equal(s1.stage, 1);

  const s2 = getCompanionStats(215);
  assert.equal(s2.level, 3);
  assert.equal(s2.stage, 2);

  const s3 = getCompanionStats(480);
  assert.equal(s3.level, 7);
  assert.equal(s3.stage, 3);

  const readyEgg = advanceEggProgress(
    { id: 'e1', tier: 'silver', needXp: 100, progressXp: 85, status: 'incubating' },
    25,
  );
  assert.equal(readyEgg?.progressXp, 100);
  assert.equal(readyEgg?.status, 'ready');

  const emptyRadar = computeSkillRadar([], {}, []);
  assert.equal(emptyRadar.length, 5);
  for (const axis of emptyRadar) {
    assert.equal(axis.score, 0);
    assert.equal(axis.sampleSize, 0);
  }

  const populatedRadar = computeSkillRadar(
    [
      {
        id: 'sub-1',
        assignmentId: 'asg-1',
        studentId: 'stu-me',
        submittedAt: 1,
        score: 2,
        maxScore: 4,
        answers: {},
        details: [
          {
            questionNumber: 1,
            questionId: 'q1',
            topic: 'Grammar & Tenses',
            level: 'nb',
            type: 'mcq',
            earned: 2,
            maxPoints: 2,
            correct: true,
          },
          {
            questionNumber: 2,
            questionId: 'q2',
            topic: 'Grammar & Tenses',
            level: 'th',
            type: 'mcq',
            earned: 0,
            maxPoints: 2,
            correct: false,
          },
        ],
      },
    ],
    {
      'w-1': updateVocabBox(updateVocabBox(updateVocabBox(undefined, 'w-1', true, 1), 'w-1', true, 2), 'w-1', true, 3),
    },
    [],
  );
  const grammarAxis = populatedRadar.find((a) => a.topic === 'Grammar & Tenses');
  const vocabAxis = populatedRadar.find((a) => a.topic === 'Vocabulary & Collocations');
  assert.equal(grammarAxis?.score, 50);
  assert.equal(grammarAxis?.sampleSize, 4);
  assert.equal(vocabAxis?.score, 75);
  assert.equal(vocabAxis?.sampleSize, 4);

  assert.equal(formatCorrectAnswer(SEED_QUESTION_BANK[0]), 'A. goes');
});
