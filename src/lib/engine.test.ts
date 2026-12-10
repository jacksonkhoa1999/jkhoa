import assert from 'node:assert/strict';
import test from 'node:test';
import { SEED_QUESTION_BANK } from '../data/seed';
import {
  advanceEggProgress,
  clearQuestionsInTopic,
  computeSkillRadar,
  deleteAllQuestionTopics,
  deleteQuestionTopics,
  evaluateMatrixCapacity,
  filterQuestionBank,
  foldVietnamese,
  formatCorrectAnswer,
  generateExamFromMatrix,
  getAvailableTopics,
  getCompanionStats,
  getTopicGrades,
  getTopicsForGrade,
  gradeSubmission,
  inferQuestionCategoryTag,
  inferQuestionGradeLevel,
  MATRIX_ANY_SELECTED_TOPIC,
  removeVocabSetById,
  scorePronunciation,
  splitPassageAndQuestion,
  updateVocabBox,
} from './engine';
import type { ExamMatrixRow, GeneratedExamQuestion, QuestionBankItem, VocabSet } from '../types';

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

test('3-tag question bank filtering narrows progressively by Topic (Unit 3) -> Category (Từ vựng) -> Level (Nhận biết)', () => {
  const bank: QuestionBankItem[] = [
    {
      id: 'u3-vocab-nb',
      subject: 'Tiếng Anh',
      topic: 'Unit 3',
      categoryTag: 'Từ vựng',
      level: 'nb',
      type: 'mcq',
      prompt: 'Choose the best word meaning "bền vững".',
      options: { A: 'sustainable', B: 'fragile', C: 'temporary', D: 'noisy' },
      answer: 'A',
      createdAt: 1,
    },
    {
      id: 'u3-vocab-th',
      subject: 'Tiếng Anh',
      topic: 'Unit 3',
      categoryTag: 'Từ vựng',
      level: 'th',
      type: 'mcq',
      prompt: 'Which collocation fits "reduce carbon ___"?',
      options: { A: 'footprint', B: 'shoeprint', C: 'handprint', D: 'blueprint' },
      answer: 'A',
      createdAt: 2,
    },
    {
      id: 'u3-gram-nb',
      subject: 'Tiếng Anh',
      topic: 'Unit 3',
      categoryTag: 'Ngữ pháp',
      level: 'nb',
      type: 'mcq',
      prompt: 'She ___ planting trees since morning.',
      options: { A: 'has been', B: 'have been', C: 'is', D: 'was' },
      answer: 'A',
      createdAt: 3,
    },
    {
      id: 'u3-order-vd',
      subject: 'Tiếng Anh',
      topic: 'Unit 3',
      categoryTag: 'Sắp xếp trật tự câu',
      level: 'vd',
      type: 'mcq',
      prompt: 'Arrange sentences a-b-c into a coherent dialogue.',
      options: { A: 'a-b-c', B: 'b-a-c', C: 'c-a-b', D: 'a-c-b' },
      answer: 'A',
      createdAt: 4,
    },
    {
      id: 'u4-vocab-nb',
      subject: 'Tiếng Anh',
      topic: 'Unit 4',
      categoryTag: 'Từ vựng',
      level: 'nb',
      type: 'mcq',
      prompt: 'Other unit vocab question.',
      options: { A: 'a', B: 'b', C: 'c', D: 'd' },
      answer: 'A',
      createdAt: 5,
    },
  ];

  // Step 1: Select Topic = Unit 3 -> 4 questions
  const step1 = filterQuestionBank(bank, { topic: 'Unit 3' });
  assert.equal(step1.length, 4);

  // Step 2: Select Category = Từ vựng -> 2 questions
  const step2 = filterQuestionBank(bank, { topic: 'Unit 3', categoryTag: 'Từ vựng' });
  assert.equal(step2.length, 2);
  assert.deepEqual(step2.map((q) => q.id), ['u3-vocab-nb', 'u3-vocab-th']);

  // Step 3: Select Level = Nhận biết ('nb') -> 1 question
  const step3 = filterQuestionBank(bank, { topic: 'Unit 3', categoryTag: 'Từ vựng', level: 'nb' });
  assert.equal(step3.length, 1);
  assert.equal(step3[0].id, 'u3-vocab-nb');

  // Legacy questions without categoryTag infer cleanly
  assert.equal(
    inferQuestionCategoryTag({ topic: 'Vocabulary & Collocations', type: 'mcq', prompt: 'word' }),
    'Từ vựng',
  );
  assert.equal(
    inferQuestionCategoryTag({ topic: 'Reading Comprehension', type: 'tf4', prompt: 'passage' }),
    'Đoạn văn',
  );
  assert.equal(
    inferQuestionCategoryTag({ topic: 'Sentence Transformation & Clauses', type: 'mcq', prompt: 'rewrite' }),
    'Sắp xếp trật tự câu',
  );

  // getAvailableTopics merges vocab set titles (cửa) without duplicates
  const topics = getAvailableTopics(bank, ['Unit 3'], [
    { title: 'Unit 3', topic: 'Environment' },
    { title: 'Unit 5: Global Warming', topic: 'Climate' },
  ]);
  assert.ok(topics.includes('Unit 3'));
  assert.ok(topics.includes('Unit 5: Global Warming'));
});

test('removeVocabSetById removes target set and re-numbers sortOrder sequentially', () => {
  const sets: VocabSet[] = [
    { id: 'vs-1', title: 'Cửa A', topic: 'A', partName: 'P1', hue: 210, sortOrder: 1, words: [] },
    { id: 'vs-2', title: 'Cửa B', topic: 'B', partName: 'P1', hue: 150, sortOrder: 2, words: [] },
    { id: 'vs-3', title: 'Cửa C', topic: 'C', partName: 'P2', hue: 30, sortOrder: 3, words: [] },
  ];
  const next = removeVocabSetById(sets, 'vs-2');
  assert.equal(next.length, 2);
  assert.deepEqual(
    next.map((s) => ({ id: s.id, sortOrder: s.sortOrder })),
    [
      { id: 'vs-1', sortOrder: 1 },
      { id: 'vs-3', sortOrder: 2 },
    ],
  );
});

test('gradeLevel filtering and multi-topic matrix selection isolate checked topics and grade strictly', () => {
  const bank: QuestionBankItem[] = [
    {
      id: 'k10-t1',
      subject: 'Tiếng Anh',
      gradeLevel: 'Khối 10',
      topic: 'Chủ đề 1',
      categoryTag: 'Từ vựng',
      level: 'nb',
      type: 'mcq',
      prompt: 'Grade 10 Topic 1 question',
      options: { A: 'a', B: 'b', C: 'c', D: 'd' },
      answer: 'A',
      createdAt: 1,
    },
    {
      id: 'k10-t2',
      subject: 'Tiếng Anh',
      gradeLevel: 'Khối 10',
      topic: 'Chủ đề 2',
      categoryTag: 'Ngữ pháp',
      level: 'nb',
      type: 'mcq',
      prompt: 'Grade 10 Topic 2 question',
      options: { A: 'a', B: 'b', C: 'c', D: 'd' },
      answer: 'A',
      createdAt: 2,
    },
    {
      id: 'k10-t3',
      subject: 'Tiếng Anh',
      gradeLevel: 'Khối 10',
      topic: 'Chủ đề 3',
      categoryTag: 'Từ vựng',
      level: 'th',
      type: 'mcq',
      prompt: 'Grade 10 Topic 3 question',
      options: { A: 'a', B: 'b', C: 'c', D: 'd' },
      answer: 'A',
      createdAt: 3,
    },
    {
      id: 'k11-t1',
      subject: 'Tiếng Anh',
      gradeLevel: 'Khối 11',
      topic: 'Chủ đề 1',
      categoryTag: 'Từ vựng',
      level: 'nb',
      type: 'mcq',
      prompt: 'Grade 11 Topic 1 question',
      options: { A: 'a', B: 'b', C: 'c', D: 'd' },
      answer: 'A',
      createdAt: 4,
    },
    {
      id: 'k12-t3',
      subject: 'Tiếng Anh',
      gradeLevel: 'Khối 12',
      topic: 'Chủ đề 3',
      categoryTag: 'Đoạn văn',
      level: 'vd',
      type: 'mcq',
      prompt: 'Grade 12 Topic 3 question',
      options: { A: 'a', B: 'b', C: 'c', D: 'd' },
      answer: 'A',
      createdAt: 5,
    },
  ];

  // inferQuestionGradeLevel defaults legacy items cleanly
  assert.equal(inferQuestionGradeLevel({ topic: 'Lớp 12: Career' }), 'Khối 12');
  assert.equal(inferQuestionGradeLevel({ topic: 'Unit 1', code: 'L11-01' }), 'Khối 11');
  assert.equal(inferQuestionGradeLevel({ topic: 'Unit 12: Career' }), 'Khối 10');
  assert.equal(inferQuestionGradeLevel({ topic: 'Grammar & Tenses' }), 'Khối 10');

  // Filter by Khối 10 + checked topics [Chủ đề 1, Chủ đề 3] -> ONLY k10-t1 and k10-t3
  const multiFiltered = filterQuestionBank(bank, {
    gradeLevel: 'Khối 10',
    topics: ['Chủ đề 1', 'Chủ đề 3'],
  });
  assert.deepEqual(
    multiFiltered.map((q) => q.id),
    ['k10-t1', 'k10-t3'],
  );

  // Empty topics selection returns zero questions
  assert.equal(filterQuestionBank(bank, { topics: [] }).length, 0);

  // Matrix capacity & generation with gradeLevel='Khối 10' and filterTopics=['Chủ đề 1', 'Chủ đề 3']
  const matrix: ExamMatrixRow[] = [
    {
      id: 'r-any',
      topic: MATRIX_ANY_SELECTED_TOPIC,
      level: 'nb',
      type: 'mcq',
      count: 3,
      pointsPerQuestion: 2,
    },
  ];
  const cap = evaluateMatrixCapacity(bank, matrix, 1, {
    gradeLevel: 'Khối 10',
    filterTopics: ['Chủ đề 1', 'Chủ đề 3'],
  });
  assert.equal(cap.rows[0].exactAvailable, 1);
  assert.equal(cap.rows[0].topicAvailable, 2);
  assert.equal(cap.rows[0].shortageOne, 1);

  const generated = generateExamFromMatrix(bank, matrix, () => 0.25, {
    gradeLevel: 'Khối 10',
    filterTopics: ['Chủ đề 1', 'Chủ đề 3'],
  });
  assert.equal(generated.questions.length, 2);
  assert.equal(generated.shortages.length, 1);
  for (const q of generated.questions) {
    assert.equal(inferQuestionGradeLevel(q), 'Khối 10');
    assert.ok(q.topic === 'Chủ đề 1' || q.topic === 'Chủ đề 3');
  }
});

test('deleteQuestionTopics, deleteAllQuestionTopics, and clearQuestionsInTopic manage topics and questions cleanly', () => {
  const bank: QuestionBankItem[] = [
    {
      id: 'q1',
      subject: 'Tiếng Anh',
      gradeLevel: 'Khối 10',
      topic: 'Grammar & Tenses',
      categoryTag: 'Ngữ pháp',
      level: 'nb',
      type: 'mcq',
      prompt: 'Grammar K10',
      options: { A: 'a', B: 'b', C: 'c', D: 'd' },
      answer: 'A',
      createdAt: 1,
    },
    {
      id: 'q2',
      subject: 'Tiếng Anh',
      gradeLevel: 'Khối 11',
      topic: 'Grammar & Tenses',
      categoryTag: 'Ngữ pháp',
      level: 'th',
      type: 'mcq',
      prompt: 'Grammar K11',
      options: { A: 'a', B: 'b', C: 'c', D: 'd' },
      answer: 'B',
      createdAt: 2,
    },
    {
      id: 'q3',
      subject: 'Tiếng Anh',
      gradeLevel: 'Khối 10',
      topic: 'Unit 3',
      categoryTag: 'Từ vựng',
      level: 'nb',
      type: 'mcq',
      prompt: 'Unit 3 vocab',
      options: { A: 'a', B: 'b', C: 'c', D: 'd' },
      answer: 'C',
      createdAt: 3,
    },
    {
      id: 'q4',
      subject: 'Tiếng Anh',
      gradeLevel: 'Khối 12',
      topic: 'Cửa 1: Daily Life',
      categoryTag: 'Đoạn văn',
      level: 'vd',
      type: 'mcq',
      prompt: 'Daily life passage',
      options: { A: 'a', B: 'b', C: 'c', D: 'd' },
      answer: 'D',
      createdAt: 4,
    },
  ];
  const vocabSets = [{ title: 'Cửa 1: Daily Life', topic: 'Daily Life' }];
  const initialTopics = ['Unit 3', 'Grammar & Tenses'];

  // 1. Delete selected topics (built-in + custom) removes their questions and hides built-in topic
  const afterDeleteTwo = deleteQuestionTopics(
    { questionBank: bank, questionTopics: initialTopics, hiddenQuestionTopics: [], vocabSets },
    ['Grammar & Tenses', 'Unit 3'],
  );
  assert.equal(afterDeleteTwo.removedTopicsCount, 2);
  assert.equal(afterDeleteTwo.removedQuestionsCount, 3);
  assert.deepEqual(
    afterDeleteTwo.questionBank.map((q) => q.id),
    ['q4'],
  );
  const remainingTopics = getAvailableTopics(
    afterDeleteTwo.questionBank,
    afterDeleteTwo.questionTopics,
    vocabSets,
    afterDeleteTwo.hiddenQuestionTopics,
  );
  assert.ok(!remainingTopics.includes('Grammar & Tenses'));
  assert.ok(!remainingTopics.includes('Unit 3'));
  assert.ok(remainingTopics.includes('Cửa 1: Daily Life'));

  // 2. Clear questions in a single topic (grade-scoped and full-topic) keeps the topic alive
  const clearedGradeOnly = clearQuestionsInTopic(
    { questionBank: bank, questionTopics: initialTopics, hiddenQuestionTopics: [], vocabSets },
    'Grammar & Tenses',
    'Khối 10',
  );
  assert.equal(clearedGradeOnly.removedQuestionsCount, 1);
  assert.deepEqual(
    clearedGradeOnly.questionBank.map((q) => q.id),
    ['q2', 'q3', 'q4'],
  );

  const clearedFullTopic = clearQuestionsInTopic(
    { questionBank: bank, questionTopics: initialTopics, hiddenQuestionTopics: [], vocabSets },
    'Grammar & Tenses',
    'all',
  );
  assert.equal(clearedFullTopic.removedQuestionsCount, 2);
  assert.deepEqual(
    clearedFullTopic.questionBank.map((q) => q.id),
    ['q3', 'q4'],
  );
  const topicsAfterClear = getAvailableTopics(
    clearedFullTopic.questionBank,
    clearedFullTopic.questionTopics,
    vocabSets,
    clearedFullTopic.hiddenQuestionTopics,
  );
  assert.ok(topicsAfterClear.includes('Grammar & Tenses'));

  // 3. Delete all topics empties both topics and question bank, including vocab-derived and built-in topics
  const afterDeleteAll = deleteAllQuestionTopics({
    questionBank: bank,
    questionTopics: initialTopics,
    hiddenQuestionTopics: [],
    vocabSets,
  });
  assert.equal(afterDeleteAll.questionBank.length, 0);
  assert.equal(afterDeleteAll.questionTopics.length, 0);
  assert.equal(afterDeleteAll.removedQuestionsCount, 4);
  assert.ok(afterDeleteAll.removedTopicsCount >= 6);
  const topicsAfterDeleteAll = getAvailableTopics(
    afterDeleteAll.questionBank,
    afterDeleteAll.questionTopics,
    vocabSets,
    afterDeleteAll.hiddenQuestionTopics,
  );
  assert.deepEqual(topicsAfterDeleteAll, []);
});

test('getTopicsForGrade strictly isolates topics and questions per Khối 10, Khối 11, and Khối 12', () => {
  const bank: QuestionBankItem[] = [
    {
      id: 'g10-1',
      subject: 'Tiếng Anh',
      gradeLevel: 'Khối 10',
      topic: 'Unit 1 - Lớp 10',
      categoryTag: 'Từ vựng',
      level: 'nb',
      type: 'mcq',
      prompt: 'K10 question',
      options: { A: 'a', B: 'b', C: 'c', D: 'd' },
      answer: 'A',
      createdAt: 1,
    },
    {
      id: 'g11-1',
      subject: 'Tiếng Anh',
      gradeLevel: 'Khối 11',
      topic: 'Unit 2 - Lớp 11',
      categoryTag: 'Ngữ pháp',
      level: 'th',
      type: 'mcq',
      prompt: 'K11 question',
      options: { A: 'a', B: 'b', C: 'c', D: 'd' },
      answer: 'B',
      createdAt: 2,
    },
    {
      id: 'g12-1',
      subject: 'Tiếng Anh',
      gradeLevel: 'Khối 12',
      topic: 'Unit 3 - Lớp 12',
      categoryTag: 'Đoạn văn',
      level: 'vd',
      type: 'mcq',
      prompt: 'K12 question',
      options: { A: 'a', B: 'b', C: 'c', D: 'd' },
      answer: 'C',
      createdAt: 3,
    },
  ];
  const customTopics = [
    'Unit 1 - Lớp 10',
    'Unit 2 - Lớp 11',
    'Unit 3 - Lớp 12',
    'Unit 4 - Trống K11',
  ];
  const topicGrades = {
    'unit 4 - trong k11': ['Khối 11' as const],
  };

  // Khối 10 shows ONLY Khối 10 topics
  assert.deepEqual(
    getTopicsForGrade(bank, customTopics, [], [], topicGrades, 'Khối 10'),
    ['Unit 1 - Lớp 10'],
  );
  // Khối 11 shows ONLY Khối 11 topics (both with questions and explicitly tagged empty topic)
  assert.deepEqual(
    getTopicsForGrade(bank, customTopics, [], [], topicGrades, 'Khối 11'),
    ['Unit 2 - Lớp 11', 'Unit 4 - Trống K11'],
  );
  // Khối 12 shows ONLY Khối 12 topics
  assert.deepEqual(
    getTopicsForGrade(bank, customTopics, [], [], topicGrades, 'Khối 12'),
    ['Unit 3 - Lớp 12'],
  );

  // Questions filtered by grade never include other grades
  assert.deepEqual(
    filterQuestionBank(bank, { gradeLevel: 'Khối 10' }).map((q) => q.id),
    ['g10-1'],
  );
  assert.deepEqual(
    filterQuestionBank(bank, { gradeLevel: 'Khối 11' }).map((q) => q.id),
    ['g11-1'],
  );
  assert.deepEqual(
    filterQuestionBank(bank, { gradeLevel: 'Khối 12' }).map((q) => q.id),
    ['g12-1'],
  );

  // Clearing questions in Khối 11 topic preserves its Khối 11 tag so it stays under Khối 11 only
  const cleared = clearQuestionsInTopic(
    { questionBank: bank, questionTopics: customTopics, hiddenQuestionTopics: [], questionTopicGrades: topicGrades },
    'Unit 2 - Lớp 11',
    'Khối 11',
  );
  assert.deepEqual(
    getTopicsForGrade(
      cleared.questionBank,
      cleared.questionTopics,
      [],
      cleared.hiddenQuestionTopics,
      cleared.questionTopicGrades,
      'Khối 11',
    ),
    ['Unit 2 - Lớp 11', 'Unit 4 - Trống K11'],
  );
  assert.ok(
    !getTopicsForGrade(
      cleared.questionBank,
      cleared.questionTopics,
      [],
      cleared.hiddenQuestionTopics,
      cleared.questionTopicGrades,
      'Khối 10',
    ).includes('Unit 2 - Lớp 11'),
  );
  assert.deepEqual(
    getTopicGrades('Unit 2 - Lớp 11', cleared.questionBank, cleared.questionTopicGrades),
    ['Khối 11'],
  );

  // Deleting all topics inside Khối 11 leaves Khối 10 and Khối 12 completely intact
  const deletedK11 = deleteAllQuestionTopics(
    { questionBank: bank, questionTopics: customTopics, hiddenQuestionTopics: [], questionTopicGrades: topicGrades },
    'Khối 11',
  );
  assert.deepEqual(
    getTopicsForGrade(
      deletedK11.questionBank,
      deletedK11.questionTopics,
      [],
      deletedK11.hiddenQuestionTopics,
      deletedK11.questionTopicGrades,
      'Khối 11',
    ),
    [],
  );
  assert.deepEqual(
    getTopicsForGrade(
      deletedK11.questionBank,
      deletedK11.questionTopics,
      [],
      deletedK11.hiddenQuestionTopics,
      deletedK11.questionTopicGrades,
      'Khối 10',
    ),
    ['Unit 1 - Lớp 10'],
  );
  assert.deepEqual(
    getTopicsForGrade(
      deletedK11.questionBank,
      deletedK11.questionTopics,
      [],
      deletedK11.hiddenQuestionTopics,
      deletedK11.questionTopicGrades,
      'Khối 12',
    ),
    ['Unit 3 - Lớp 12'],
  );
});

test('splitPassageAndQuestion cleanly separates explicit passages, legacy inline passages, and regular questions', () => {
  const explicit = splitPassageAndQuestion({
    passage: 'Ecotourism protects fragile nature.',
    prompt: 'What does ecotourism protect?',
  });
  assert.equal(explicit.passage, 'Ecotourism protects fragile nature.');
  assert.equal(explicit.questionPrompt, 'What does ecotourism protect?');

  const legacy = splitPassageAndQuestion({
    prompt:
      'Passage: "Digital flashcards use spaced repetition." Why are digital flashcards effective?',
  });
  assert.equal(legacy.passage, 'Digital flashcards use spaced repetition.');
  assert.equal(legacy.questionPrompt, 'Why are digital flashcards effective?');

  const regular = splitPassageAndQuestion({
    prompt: 'She ___ to school every day.',
  });
  assert.equal(regular.passage, undefined);
  assert.equal(regular.questionPrompt, 'She ___ to school every day.');

  // Seeded Reading Comprehension items all have explicit separate passage and prompt
  const seededReading = SEED_QUESTION_BANK.filter((q) => q.topic === 'Reading Comprehension');
  assert.ok(seededReading.length >= 6);
  for (const item of seededReading) {
    assert.ok(item.passage && item.passage.length > 20, `Expected explicit passage on ${item.id}`);
    assert.ok(item.prompt.length > 5 && !item.prompt.includes(item.passage));
  }

  // Search query matches inside passage text too
  const foundByPassage = filterQuestionBank(SEED_QUESTION_BANK, { query: 'fragile ecosystems' });
  assert.ok(foundByPassage.some((q) => q.id === 'seed-eng-read-tf-1'));
});



