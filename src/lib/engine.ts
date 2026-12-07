import type {
  CognitiveLevel,
  ExamMatrixRow,
  GeneratedExamQuestion,
  IncubatorEgg,
  MistakeRecord,
  QuestionBankItem,
  QuestionGradeDetail,
  StudentAnswerMap,
  Submission,
  VocabProgress,
} from '../types';

export const LEVEL_LABELS: Record<CognitiveLevel, string> = {
  nb: 'Nhận biết',
  th: 'Thông hiểu',
  vd: 'Vận dụng',
  vdc: 'Vận dụng cao',
};

export const SKILL_TOPICS = [
  'Grammar & Tenses',
  'Vocabulary & Collocations',
  'Communication & Everyday English',
  'Sentence Transformation & Clauses',
  'Reading Comprehension',
] as const;

export const SKILL_SHORT_LABELS: Record<string, string> = {
  'Grammar & Tenses': 'Ngữ pháp',
  'Vocabulary & Collocations': 'Từ vựng',
  'Communication & Everyday English': 'Giao tiếp',
  'Sentence Transformation & Clauses': 'Viết lại câu',
  'Reading Comprehension': 'Đọc hiểu',
};

/** Remove Vietnamese diacritics for forgiving search matching */
export function foldVietnamese(input: string): string {
  return String(input || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'd')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();
}

export function normalizeEnglish(input: string): string {
  return String(input || '')
    .toLowerCase()
    .replace(/[’`]/g, "'")
    .replace(/[^a-z0-9\s']/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

export function levenshtein(a: string, b: string): number {
  const m = a.length;
  const n = b.length;
  const dp: number[][] = Array.from({ length: m + 1 }, () => Array(n + 1).fill(0));
  for (let i = 0; i <= m; i++) dp[i][0] = i;
  for (let j = 0; j <= n; j++) dp[0][j] = j;
  for (let i = 1; i <= m; i++) {
    for (let j = 1; j <= n; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      dp[i][j] = Math.min(dp[i - 1][j] + 1, dp[i][j - 1] + 1, dp[i - 1][j - 1] + cost);
    }
  }
  return dp[m][n];
}

/**
 * Grade an exam submission following Vietnamese Ministry of Education (GD&ĐT 2025) rules:
 * - MCQ: full points for exact match, 0 otherwise
 * - TF4 (4 statements a, b, c, d): 1 correct = 10%, 2 = 25%, 3 = 50%, 4 = 100%
 */
export function gradeSubmission(
  questions: GeneratedExamQuestion[],
  answers: StudentAnswerMap,
): {
  score: number;
  maxScore: number;
  details: QuestionGradeDetail[];
  missedQuestions: GeneratedExamQuestion[];
} {
  const tfMultipliers = [0, 0.1, 0.25, 0.5, 1];
  let totalEarned = 0;
  let totalMax = 0;
  const details: QuestionGradeDetail[] = [];
  const missedQuestions: GeneratedExamQuestion[] = [];

  for (const q of questions) {
    const maxPts = q.pointsPerQuestion;
    totalMax += maxPts;
    const rawAns = answers[String(q.questionNumber)];
    let earned = 0;
    let isPerfect = false;

    if (q.type === 'mcq' && typeof q.answer === 'string') {
      if (rawAns === q.answer) {
        earned = maxPts;
        isPerfect = true;
      }
    } else if (q.type === 'tf4' && typeof q.answer === 'object') {
      const answerMap = q.answer;
      const studentObj =
        rawAns && typeof rawAns === 'object' ? rawAns : ({} as Partial<Record<'a' | 'b' | 'c' | 'd', boolean>>);
      let matched = 0;
      (['a', 'b', 'c', 'd'] as const).forEach((sub) => {
        if (typeof studentObj[sub] === 'boolean' && studentObj[sub] === answerMap[sub]) {
          matched += 1;
        }
      });
      earned = Math.round(maxPts * tfMultipliers[matched] * 100) / 100;
      isPerfect = matched === 4;
    }

    totalEarned += earned;
    if (!isPerfect) {
      missedQuestions.push(q);
    }
    details.push({
      questionNumber: q.questionNumber,
      questionId: q.id,
      topic: q.topic,
      level: q.level,
      type: q.type,
      earned,
      maxPoints: maxPts,
      correct: isPerfect,
    });
  }

  return {
    score: Math.round(totalEarned * 100) / 100,
    maxScore: Math.round(totalMax * 100) / 100,
    details,
    missedQuestions,
  };
}

function topicMatches(bankTopic: string, rowTopic: string): boolean {
  const bt = foldVietnamese(bankTopic);
  const rt = foldVietnamese(rowTopic);
  if (!bt || !rt) return false;
  return bt === rt;
}

/** Collect all unique topics across default skills, teacher custom topics, and question bank items */
export function getAvailableTopics(
  bank: QuestionBankItem[],
  customTopics: string[] = [],
): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  const push = (raw: string) => {
    const clean = String(raw || '').trim();
    if (!clean) return;
    const key = foldVietnamese(clean);
    if (seen.has(key)) return;
    seen.add(key);
    out.push(clean);
  };
  for (const t of SKILL_TOPICS) push(t);
  for (const t of customTopics) push(t);
  for (const q of bank) push(q.topic);
  return out;
}

export function getTopicDisplayLabel(topic: string): string {
  return SKILL_SHORT_LABELS[topic] || topic;
}

export interface MatrixRowCapacity {
  rowId: string;
  exactAvailable: number;
  topicAvailable: number;
  neededOne: number;
  neededAll: number;
  shortageOne: number;
  shortageAll: number;
}

export function evaluateMatrixCapacity(
  bank: QuestionBankItem[],
  matrix: ExamMatrixRow[],
  classCount = 3,
  filterTopic?: string,
): {
  rows: MatrixRowCapacity[];
  totalQuestions: number;
  totalPoints: number;
  shortageOne: number;
} {
  const scopedBank =
    filterTopic && filterTopic !== 'all'
      ? bank.filter((b) => topicMatches(b.topic, filterTopic))
      : bank;

  let totalQuestions = 0;
  let totalPoints = 0;
  let shortageOne = 0;
  const rows: MatrixRowCapacity[] = matrix.map((row) => {
    const targetTopic = filterTopic && filterTopic !== 'all' ? filterTopic : row.topic;
    const exactAvailable = scopedBank.filter(
      (b) => b.type === row.type && b.level === row.level && topicMatches(b.topic, targetTopic),
    ).length;
    const topicAvailable = scopedBank.filter(
      (b) => b.type === row.type && topicMatches(b.topic, targetTopic),
    ).length;
    const neededOne = Math.max(1, Math.round(row.count));
    const neededAll = neededOne * Math.max(1, classCount);
    const sOne = Math.max(0, neededOne - topicAvailable);
    const sAll = Math.max(0, neededAll - exactAvailable);
    totalQuestions += neededOne;
    totalPoints += neededOne * row.pointsPerQuestion;
    shortageOne += sOne;
    return {
      rowId: row.id,
      exactAvailable,
      topicAvailable,
      neededOne,
      neededAll,
      shortageOne: sOne,
      shortageAll: sAll,
    };
  });
  return {
    rows,
    totalQuestions,
    totalPoints: Math.round(totalPoints * 100) / 100,
    shortageOne,
  };
}

function shuffleArray<T>(items: T[], rng: () => number): T[] {
  const arr = items.slice();
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    const tmp = arr[i];
    arr[i] = arr[j];
    arr[j] = tmp;
  }
  return arr;
}

export interface MatrixShortageDetail {
  rowId: string;
  topic: string;
  level: CognitiveLevel;
  type: QuestionBankItem['type'];
  requested: number;
  picked: number;
}

/**
 * Generate a randomized exam strictly from matching topic(s) in the question bank.
 * Automatically shuffles MCQ options A/B/C/D and re-maps the correct answer letter.
 * Never pulls questions from unrelated topics.
 */
export function generateExamFromMatrix(
  bank: QuestionBankItem[],
  matrix: ExamMatrixRow[],
  rng: () => number = Math.random,
  options?: {
    filterTopic?: string;
    allowFallbackPlaceholders?: boolean;
  },
): {
  questions: GeneratedExamQuestion[];
  fromBankCount: number;
  fallbackCount: number;
  totalPoints: number;
  shortages: MatrixShortageDetail[];
} {
  const filterTopic = options?.filterTopic && options.filterTopic !== 'all' ? options.filterTopic : undefined;
  const allowFallbackPlaceholders = options?.allowFallbackPlaceholders ?? false;
  const scopedBank = filterTopic
    ? bank.filter((b) => topicMatches(b.topic, filterTopic))
    : bank;

  const usedIds = new Set<string>();
  const generated: GeneratedExamQuestion[] = [];
  const shortages: MatrixShortageDetail[] = [];
  let fromBankCount = 0;
  let fallbackCount = 0;
  let qNum = 1;

  for (const row of matrix) {
    const need = Math.max(1, Math.round(row.count));
    const targetTopic = filterTopic ?? row.topic;

    // 1. Exact match: same topic + same type + same cognitive level
    const exactPool = shuffleArray(
      scopedBank.filter(
        (b) =>
          !usedIds.has(b.id) &&
          b.type === row.type &&
          b.level === row.level &&
          topicMatches(b.topic, targetTopic),
      ),
      rng,
    );

    // 2. Same topic + same type (other cognitive levels if exact level runs short)
    const sameTopicSameTypePool = shuffleArray(
      scopedBank.filter(
        (b) =>
          !usedIds.has(b.id) &&
          b.type === row.type &&
          b.level !== row.level &&
          topicMatches(b.topic, targetTopic),
      ),
      rng,
    );

    // STRICT TOPIC ISOLATION: Never pull questions from other topics!
    const combined = [...exactPool, ...sameTopicSameTypePool];
    const picked: QuestionBankItem[] = [];
    for (const candidate of combined) {
      if (picked.length >= need) break;
      if (usedIds.has(candidate.id)) continue;
      usedIds.add(candidate.id);
      picked.push(candidate);
    }

    for (const src of picked) {
      fromBankCount += 1;
      if (src.type === 'mcq' && src.options && typeof src.answer === 'string') {
        const letters: ('A' | 'B' | 'C' | 'D')[] = ['A', 'B', 'C', 'D'];
        const correctText = src.options[src.answer];
        const shuffledEntries = shuffleArray(
          letters.map((l) => src.options![l]),
          rng,
        );
        const nextOptions: Record<'A' | 'B' | 'C' | 'D', string> = {
          A: shuffledEntries[0],
          B: shuffledEntries[1],
          C: shuffledEntries[2],
          D: shuffledEntries[3],
        };
        const newAnswer = (letters.find((l) => nextOptions[l] === correctText) || 'A') as
          | 'A'
          | 'B'
          | 'C'
          | 'D';
        generated.push({
          ...src,
          options: nextOptions,
          answer: newAnswer,
          questionNumber: qNum++,
          pointsPerQuestion: row.pointsPerQuestion,
          fromBank: true,
        });
      } else {
        generated.push({
          ...src,
          questionNumber: qNum++,
          pointsPerQuestion: row.pointsPerQuestion,
          fromBank: true,
        });
      }
    }

    if (picked.length < need) {
      shortages.push({
        rowId: row.id,
        topic: targetTopic,
        level: row.level,
        type: row.type,
        requested: need,
        picked: picked.length,
      });

      if (allowFallbackPlaceholders) {
        while (picked.length < need) {
          fallbackCount += 1;
          const idx = picked.length + 1;
          if (row.type === 'mcq') {
            generated.push({
              id: `tpl-${row.id}-${idx}`,
              subject: 'Tiếng Anh',
              topic: targetTopic,
              level: row.level,
              type: 'mcq',
              prompt: `[Khung mẫu ${LEVEL_LABELS[row.level]}] Câu hỏi ${targetTopic} #${idx}`,
              options: { A: 'Đáp án A', B: 'Đáp án B', C: 'Đáp án C', D: 'Đáp án D' },
              answer: 'A',
              createdAt: Date.now(),
              questionNumber: qNum++,
              pointsPerQuestion: row.pointsPerQuestion,
              fromBank: false,
            });
          } else {
            generated.push({
              id: `tpl-${row.id}-${idx}`,
              subject: 'Tiếng Anh',
              topic: targetTopic,
              level: row.level,
              type: 'tf4',
              prompt: `[Khung mẫu ${LEVEL_LABELS[row.level]}] Nhận định Đúng/Sai chủ đề ${targetTopic}`,
              statements: { a: 'Ý a', b: 'Ý b', c: 'Ý c', d: 'Ý d' },
              answer: { a: true, b: false, c: true, d: false },
              createdAt: Date.now(),
              questionNumber: qNum++,
              pointsPerQuestion: row.pointsPerQuestion,
              fromBank: false,
            });
          }
          picked.push(generated[generated.length - 1]);
        }
      }
    }
  }

  const totalPoints =
    Math.round(generated.reduce((sum, q) => sum + q.pointsPerQuestion, 0) * 100) / 100;

  return { questions: generated, fromBankCount, fallbackCount, totalPoints, shortages };
}

/** Leitner Spaced Repetition update */
export function updateVocabBox(
  prev: VocabProgress | undefined,
  wordId: string,
  isCorrect: boolean,
  nowMs: number = Date.now(),
): VocabProgress {
  const dayMs = 24 * 60 * 60 * 1000;
  const intervals = [0, 1, 3, 7, 14]; // days per box
  const prevBox = prev ? prev.box : 0;
  const nextBox = isCorrect ? Math.min(4, prevBox + 1) : 1;
  return {
    wordId,
    box: nextBox,
    correctCount: (prev?.correctCount ?? 0) + (isCorrect ? 1 : 0),
    wrongCount: (prev?.wrongCount ?? 0) + (isCorrect ? 0 : 1),
    dueAt: nowMs + intervals[nextBox] * dayMs,
    lastAt: nowMs,
  };
}

/** Word-level pronunciation accuracy scoring (0-100) using LCS + Levenshtein */
export function scorePronunciation(
  target: string,
  heard: string,
): { score: number; marks: boolean[]; tokens: string[] } {
  const tokens = String(target).split(/\s+/).filter(Boolean);
  const t = tokens.map(normalizeEnglish);
  const h = normalizeEnglish(heard).split(' ').filter(Boolean);
  const marks = t.map((w) => w === '');
  const idx: number[] = [];
  t.forEach((w, k) => {
    if (w !== '') idx.push(k);
  });

  if (!idx.length || !h.length) {
    return { score: 0, marks, tokens };
  }

  const similarity = (a: string, b: string): number => {
    if (a === b) return 1;
    const maxLen = Math.max(a.length, b.length);
    return maxLen ? 1 - levenshtein(a, b) / maxLen : 0;
  };

  if (idx.length === 1) {
    const w = t[idx[0]];
    let best = similarity(w, h.join(''));
    for (const candidate of h) {
      best = Math.max(best, similarity(w, candidate));
    }
    marks[idx[0]] = best >= 0.72;
    return { score: Math.max(0, Math.min(100, Math.round(best * 100))), marks, tokens };
  }

  const n = idx.length;
  const m = h.length;
  const dp: number[][] = Array.from({ length: n + 1 }, () => Array(m + 1).fill(0));
  for (let i = 1; i <= n; i++) {
    for (let j = 1; j <= m; j++) {
      const sim = similarity(t[idx[i - 1]], h[j - 1]);
      dp[i][j] = Math.max(
        dp[i - 1][j],
        dp[i][j - 1],
        sim >= 0.72 ? dp[i - 1][j - 1] + sim : 0,
      );
    }
  }
  let i = n;
  let j = m;
  while (i > 0 && j > 0) {
    const sim = similarity(t[idx[i - 1]], h[j - 1]);
    if (sim >= 0.72 && Math.abs(dp[i][j] - (dp[i - 1][j - 1] + sim)) < 1e-6) {
      marks[idx[i - 1]] = true;
      i -= 1;
      j -= 1;
    } else if (dp[i - 1][j] >= dp[i][j - 1]) {
      i -= 1;
    } else {
      j -= 1;
    }
  }
  const extraPenalty = Math.max(0, m - n) * 0.05;
  const score = Math.max(0, Math.min(100, Math.round((dp[n][m] / n - extraPenalty) * 100)));
  return { score, marks, tokens };
}

/** Companion level & evolution stage math */
export function getCompanionStats(xp: number): {
  level: number;
  stage: 1 | 2 | 3;
  stageName: string;
  currentLevelXp: number;
  nextLevelXp: number;
  progressPct: number;
} {
  const safeXp = Math.max(0, Math.floor(xp));
  const level = Math.floor(safeXp / 80) + 1;
  const currentLevelXp = safeXp % 80;
  const nextLevelXp = 80;
  const stage: 1 | 2 | 3 = level >= 6 ? 3 : level >= 3 ? 2 : 1;
  const stageName = stage === 3 ? 'Linh thú Huyền thoại' : stage === 2 ? 'Linh thú Trưởng thành' : 'Ấu thú';
  return {
    level,
    stage,
    stageName,
    currentLevelXp,
    nextLevelXp,
    progressPct: Math.round((currentLevelXp / nextLevelXp) * 100),
  };
}

export function advanceEggProgress(egg: IncubatorEgg | null, gainedXp: number): IncubatorEgg | null {
  if (!egg || egg.status === 'hatched') return egg;
  const nextProgress = Math.min(egg.needXp, egg.progressXp + Math.max(0, gainedXp));
  return {
    ...egg,
    progressXp: nextProgress,
    status: nextProgress >= egg.needXp ? 'ready' : 'incubating',
  };
}

/** Compute 5-axis mastery radar scores (0..100) from real submissions, vocab & mistakes */
export function computeSkillRadar(
  submissions: Submission[],
  vocabProgress: Record<string, VocabProgress>,
  mistakes: MistakeRecord[],
): { topic: string; shortLabel: string; score: number; sampleSize: number }[] {
  const buckets: Record<string, { earned: number; max: number }> = {
    'Grammar & Tenses': { earned: 0, max: 0 },
    'Vocabulary & Collocations': { earned: 0, max: 0 },
    'Communication & Everyday English': { earned: 0, max: 0 },
    'Sentence Transformation & Clauses': { earned: 0, max: 0 },
    'Reading Comprehension': { earned: 0, max: 0 },
  };

  for (const sub of submissions) {
    for (const d of sub.details) {
      if (!buckets[d.topic]) continue;
      buckets[d.topic].earned += d.earned;
      buckets[d.topic].max += d.maxPoints;
    }
  }

  // Factor vocab Leitner mastery into Vocabulary axis
  const vItems = Object.values(vocabProgress);
  if (vItems.length > 0) {
    const masteredRatio =
      vItems.reduce((acc, v) => acc + Math.min(4, v.box) / 4, 0) / vItems.length;
    buckets['Vocabulary & Collocations'].earned += masteredRatio * 4;
    buckets['Vocabulary & Collocations'].max += 4;
  }

  // Penalty for unresolved mistakes in Mistake Clinic
  const unresolvedByTopic: Record<string, number> = {};
  for (const m of mistakes) {
    if (!m.resolved) {
      unresolvedByTopic[m.topic] = (unresolvedByTopic[m.topic] || 0) + 1;
    }
  }

  return SKILL_TOPICS.map((topic) => {
    const bucket = buckets[topic];
    const unresolved = unresolvedByTopic[topic] || 0;
    if (bucket.max === 0 && unresolved === 0) {
      return {
        topic,
        shortLabel: SKILL_SHORT_LABELS[topic] || topic,
        score: 0,
        sampleSize: 0,
      };
    }
    const rawPct = bucket.max > 0 ? (bucket.earned / bucket.max) * 100 : 0;
    const penalty = unresolved * 4;
    const clamped = Math.max(0, Math.min(100, Math.round(rawPct - penalty)));
    return {
      topic,
      shortLabel: SKILL_SHORT_LABELS[topic] || topic,
      score: clamped,
      sampleSize: Math.round(bucket.max) + unresolved,
    };
  });
}

/** Format answer key for human-readable display */
export function formatCorrectAnswer(q: QuestionBankItem): string {
  if (q.type === 'mcq' && typeof q.answer === 'string') {
    const text = q.options?.[q.answer] || '';
    return `${q.answer}. ${text}`;
  }
  if (q.type === 'tf4' && typeof q.answer === 'object') {
    const answerMap = q.answer;
    return (['a', 'b', 'c', 'd'] as const)
      .map((k) => `${k}: ${answerMap[k] ? 'Đúng' : 'Sai'}`)
      .join(' · ');
  }
  return '';
}
