import type { QuestionBankItem } from '../types';

export const BOMB_INITIAL_SECONDS = 15;
export const WRONG_WIRE_PENALTY_SECONDS = 4;
export const TOTAL_BOMBS_PER_MISSION = 10;
export const DEFUSE_TRANSITION_SECONDS = 1.05;

export type GrammarBombPhase =
  | 'title'
  | 'playing'
  | 'paused'
  | 'defused_transition'
  | 'victory'
  | 'detonated';

export type WireColorId = 'red' | 'blue' | 'amber' | 'emerald';

export interface WireSpec {
  id: WireColorId;
  letter: 'A' | 'B' | 'C' | 'D';
  hotkey: string;
  label: string;
  stroke: string;
  stripe: string;
  glow: string;
}

export const WIRE_SPECS: readonly [WireSpec, WireSpec, WireSpec, WireSpec] = [
  {
    id: 'red',
    letter: 'A',
    hotkey: 'A / 1',
    label: 'Dây Đỏ',
    stroke: '#ef4444',
    stripe: '#fecaca',
    glow: 'rgba(239, 68, 68, 0.45)',
  },
  {
    id: 'blue',
    letter: 'B',
    hotkey: 'B / 2',
    label: 'Dây Lam',
    stroke: '#3b82f6',
    stripe: '#bfdbfe',
    glow: 'rgba(59, 130, 246, 0.45)',
  },
  {
    id: 'amber',
    letter: 'C',
    hotkey: 'C / 3',
    label: 'Dây Vàng',
    stroke: '#f59e0b',
    stripe: '#fef08a',
    glow: 'rgba(245, 158, 11, 0.45)',
  },
  {
    id: 'emerald',
    letter: 'D',
    hotkey: 'D / 4',
    label: 'Dây Lục',
    stroke: '#10b981',
    stripe: '#a7f3d0',
    glow: 'rgba(16, 185, 129, 0.45)',
  },
];

export interface GrammarBombQuestion {
  id: string;
  topic: string;
  prompt: string;
  options: [string, string, string, string];
  correctIndex: number;
  explanation: string;
}

export type BombSoundEvent =
  | 'tick_urgent'
  | 'wire_correct'
  | 'wire_wrong'
  | 'bomb_explode'
  | 'mission_victory';

export interface GrammarBombSimulation {
  phase: GrammarBombPhase;
  totalBombs: number;
  bombIndex: number; // 0..totalBombs-1
  timeLeft: number; // 15.0 -> 0.0
  transitionTimer: number;
  cutWrongIndices: number[];
  cutCorrectIndex: number | null;
  score: number;
  combo: number;
  bestCombo: number;
  bombsDefused: number;
  wrongCuts: number;
  totalTimeSaved: number;
  penaltyFlash: number; // 0..1
  defuseFlash: number; // 0..1
  shake: number; // 0..14
  endedEarly: boolean;
  lastTickSecond: number;
}

export interface WireCutResult {
  handled: boolean;
  correct?: boolean;
  detonated?: boolean;
  pointsEarned?: number;
  penaltySeconds?: number;
  events: BombSoundEvent[];
}

export interface GrammarBombRewardSummary {
  xp: number;
  coins: number;
  victoryBonusXp: number;
  victoryBonusCoins: number;
  rankLabel: string;
}

export function createInitialBombSimulation(
  phase: GrammarBombPhase = 'title',
  totalBombs = TOTAL_BOMBS_PER_MISSION,
): GrammarBombSimulation {
  return {
    phase,
    totalBombs: Math.max(1, totalBombs),
    bombIndex: 0,
    timeLeft: BOMB_INITIAL_SECONDS,
    transitionTimer: 0,
    cutWrongIndices: [],
    cutCorrectIndex: null,
    score: 0,
    combo: 0,
    bestCombo: 0,
    bombsDefused: 0,
    wrongCuts: 0,
    totalTimeSaved: 0,
    penaltyFlash: 0,
    defuseFlash: 0,
    shake: 0,
    endedEarly: false,
    lastTickSecond: BOMB_INITIAL_SECONDS,
  };
}

export function cutBombWire(
  sim: GrammarBombSimulation,
  wireIndex: number,
  question: Pick<GrammarBombQuestion, 'correctIndex'>,
): WireCutResult {
  if (sim.phase !== 'playing') {
    return { handled: false, events: [] };
  }
  if (wireIndex < 0 || wireIndex > 3) {
    return { handled: false, events: [] };
  }
  if (sim.cutWrongIndices.includes(wireIndex) || sim.cutCorrectIndex !== null) {
    return { handled: false, events: [] };
  }

  if (wireIndex === question.correctIndex) {
    sim.cutCorrectIndex = wireIndex;
    sim.bombsDefused += 1;
    sim.combo += 1;
    sim.bestCombo = Math.max(sim.bestCombo, sim.combo);
    const timeBonus = Math.round(sim.timeLeft * 10);
    const comboBonus = (sim.combo - 1) * 25;
    const pointsEarned = 100 + timeBonus + comboBonus;
    sim.score += pointsEarned;
    sim.totalTimeSaved += sim.timeLeft;
    sim.defuseFlash = 1;
    sim.phase = 'defused_transition';
    sim.transitionTimer = DEFUSE_TRANSITION_SECONDS;

    const events: BombSoundEvent[] = ['wire_correct'];
    return {
      handled: true,
      correct: true,
      detonated: false,
      pointsEarned,
      events,
    };
  }

  // Wrong wire: deduct 4 seconds straight from the timer!
  sim.cutWrongIndices.push(wireIndex);
  sim.combo = 0;
  sim.wrongCuts += 1;
  sim.penaltyFlash = 1;
  sim.shake = Math.max(sim.shake, 11);
  sim.timeLeft = Math.max(0, Number((sim.timeLeft - WRONG_WIRE_PENALTY_SECONDS).toFixed(3)));
  sim.lastTickSecond = Math.ceil(sim.timeLeft);

  if (sim.timeLeft <= 0) {
    sim.timeLeft = 0;
    sim.phase = 'detonated';
    sim.shake = 16;
    return {
      handled: true,
      correct: false,
      detonated: true,
      penaltySeconds: WRONG_WIRE_PENALTY_SECONDS,
      events: ['wire_wrong', 'bomb_explode'],
    };
  }

  return {
    handled: true,
    correct: false,
    detonated: false,
    penaltySeconds: WRONG_WIRE_PENALTY_SECONDS,
    events: ['wire_wrong'],
  };
}

export function stepGrammarBomb(sim: GrammarBombSimulation, rawDt: number): BombSoundEvent[] {
  const events: BombSoundEvent[] = [];
  const dt = Math.max(0, Math.min(0.05, rawDt));
  if (dt === 0) return events;

  sim.penaltyFlash = Math.max(0, sim.penaltyFlash - dt * 2.2);
  sim.defuseFlash = Math.max(0, sim.defuseFlash - dt * 1.9);
  sim.shake = Math.max(0, sim.shake - dt * 34);

  if (sim.phase === 'playing') {
    sim.timeLeft = Math.max(0, sim.timeLeft - dt);
    const currentWhole = Math.ceil(sim.timeLeft);
    if (currentWhole < sim.lastTickSecond) {
      sim.lastTickSecond = currentWhole;
      if (currentWhole > 0 && currentWhole <= 5) {
        events.push('tick_urgent');
      }
    }
    if (sim.timeLeft <= 0) {
      sim.timeLeft = 0;
      sim.phase = 'detonated';
      sim.shake = 16;
      events.push('bomb_explode');
    }
    return events;
  }

  if (sim.phase === 'defused_transition') {
    sim.transitionTimer -= dt;
    if (sim.transitionTimer <= 0) {
      if (sim.bombsDefused >= sim.totalBombs) {
        sim.phase = 'victory';
        events.push('mission_victory');
      } else {
        sim.bombIndex += 1;
        sim.timeLeft = BOMB_INITIAL_SECONDS;
        sim.lastTickSecond = BOMB_INITIAL_SECONDS;
        sim.cutWrongIndices = [];
        sim.cutCorrectIndex = null;
        sim.phase = 'playing';
      }
    }
  }

  return events;
}

export function calculateGrammarBombReward(
  sim: Pick<
    GrammarBombSimulation,
    'phase' | 'bombsDefused' | 'bestCombo' | 'totalTimeSaved' | 'wrongCuts'
  >,
): GrammarBombRewardSummary {
  const isVictory = sim.phase === 'victory';
  const baseXp =
    sim.bombsDefused * 11 +
    sim.bestCombo * 4 +
    Math.floor(sim.totalTimeSaved * 0.4);
  const baseCoins =
    sim.bombsDefused * 9 +
    sim.bestCombo * 3 +
    Math.floor(sim.totalTimeSaved * 0.25);

  const victoryBonusXp = isVictory ? 45 + (sim.wrongCuts === 0 ? 20 : 0) : 0;
  const victoryBonusCoins = isVictory ? 35 + (sim.wrongCuts === 0 ? 15 : 0) : 0;

  const engaged = sim.bombsDefused > 0;
  const xp = engaged ? Math.max(15, baseXp + victoryBonusXp) : 0;
  const coins = engaged ? Math.max(10, baseCoins + victoryBonusCoins) : 0;

  let rankLabel = 'Thực Tập Sinh Gỡ Bom';
  if (isVictory && sim.wrongCuts === 0) rankLabel = 'Bậc Thầy Gỡ Bom Hoàn Hảo';
  else if (isVictory) rankLabel = 'Chuyên Gia Ngữ Pháp';
  else if (sim.bombsDefused >= 6) rankLabel = 'Kỹ Thuật Viên Bản Lĩnh';
  else if (sim.bombsDefused >= 3) rankLabel = 'Chiến Binh Bình Tĩnh';

  return {
    xp,
    coins,
    victoryBonusXp,
    victoryBonusCoins,
    rankLabel,
  };
}

const CURATED_GRAMMAR_BOMB_QUESTIONS: GrammarBombQuestion[] = [
  {
    id: 'gb-1',
    topic: 'Chia thì · Hiện tại hoàn thành',
    prompt: 'Minh _____ in this coastal city since he was ten years old.',
    options: ['lived', 'has lived', 'is living', 'lives'],
    correctIndex: 1,
    explanation: 'Có "since + mốc quá khứ" nên chia thì Hiện tại hoàn thành: has lived.',
  },
  {
    id: 'gb-2',
    topic: 'V-ing / to-V',
    prompt: 'My sister enjoys _____ English podcasts while walking to school.',
    options: ['to listen to', 'listening to', 'listen to', 'listened to'],
    correctIndex: 1,
    explanation: 'Sau động từ "enjoy" luôn dùng danh động từ (V-ing): enjoy listening to.',
  },
  {
    id: 'gb-3',
    topic: 'Mệnh đề quan hệ',
    prompt: 'The scientist _____ discovered this clean energy method won an award.',
    options: ['which', 'who', 'whose', 'whom'],
    correctIndex: 1,
    explanation: '"The scientist" chỉ người và đứng trước động từ "discovered" nên dùng đại từ quan hệ "who".',
  },
  {
    id: 'gb-4',
    topic: 'Giới từ',
    prompt: 'Students are really interested _____ joining the robotics club this term.',
    options: ['on', 'at', 'in', 'with'],
    correctIndex: 2,
    explanation: 'Cụm tính từ cố định: be interested in + V-ing/N (hứng thú với).',
  },
  {
    id: 'gb-5',
    topic: 'Chia thì · Quá khứ tiếp diễn',
    prompt: 'When the teacher entered the lab, the students _____ an experiment.',
    options: ['do', 'were doing', 'have done', 'are doing'],
    correctIndex: 1,
    explanation: 'Hành động đang diễn ra trong quá khứ (were doing) bị hành động khác chen vào (entered).',
  },
  {
    id: 'gb-6',
    topic: 'V-ing / to-V',
    prompt: 'After a long discussion, our team decided _____ the design immediately.',
    options: ['improving', 'improve', 'to improve', 'improved'],
    correctIndex: 2,
    explanation: 'Cấu trúc "decide + to-V" (quyết định làm gì): decided to improve.',
  },
  {
    id: 'gb-7',
    topic: 'Mệnh đề quan hệ',
    prompt: 'That is the student _____ essay received the highest mark in class.',
    options: ['who', 'which', 'whose', 'where'],
    correctIndex: 2,
    explanation: 'Chỉ sự sở hữu trước danh từ "essay" (bài luận của bạn học sinh ấy) dùng "whose".',
  },
  {
    id: 'gb-8',
    topic: 'Giới từ',
    prompt: 'Success in learning English depends heavily _____ daily practice.',
    options: ['in', 'on', 'at', 'of'],
    correctIndex: 1,
    explanation: 'Động từ "depend" luôn đi với giới từ "on": depend on (phụ thuộc vào).',
  },
  {
    id: 'gb-9',
    topic: 'V-ing / to-V',
    prompt: 'We are looking forward to _____ from your school next week.',
    options: ['hear', 'heard', 'hearing', 'to hear'],
    correctIndex: 2,
    explanation: 'Cụm "look forward to" có "to" là giới từ nên sau đó dùng V-ing: hearing.',
  },
  {
    id: 'gb-10',
    topic: 'Câu điều kiện loại 2',
    prompt: 'If I _____ enough free time, I would learn to play the guitar.',
    options: ['have', 'had', 'will have', 'having'],
    correctIndex: 1,
    explanation: 'Câu điều kiện loại 2 (giả định trái hiện tại): If + S + V2/ed, S + would + V.',
  },
  {
    id: 'gb-11',
    topic: 'Giới từ',
    prompt: 'Nam apologized _____ arriving five minutes late for the presentation.',
    options: ['about', 'to', 'for', 'with'],
    correctIndex: 2,
    explanation: 'Cấu trúc "apologize for + V-ing/N" (xin lỗi vì điều gì).',
  },
  {
    id: 'gb-12',
    topic: 'Mệnh đề quan hệ',
    prompt: 'This is the quiet library _____ we usually revise before final exams.',
    options: ['which', 'where', 'who', 'whose'],
    correctIndex: 1,
    explanation: 'Thay thế cho trạng ngữ chỉ nơi chốn "in the library" dùng trạng từ quan hệ "where".',
  },
  {
    id: 'gb-13',
    topic: 'Chia thì · Quá khứ hoàn thành',
    prompt: 'By the time the bus arrived, Lan _____ already walked to school.',
    options: ['has', 'had', 'was', 'did'],
    correctIndex: 1,
    explanation: 'Hành động xảy ra trước một mốc quá khứ ("By the time + V2") dùng Quá khứ hoàn thành: had + V3.',
  },
  {
    id: 'gb-14',
    topic: 'V-ing / to-V',
    prompt: 'To stay healthy, you should avoid _____ too much sugary soda.',
    options: ['to drink', 'drink', 'drinking', 'drank'],
    correctIndex: 2,
    explanation: 'Động từ "avoid" luôn đi với V-ing (tránh làm gì): avoid drinking.',
  },
  {
    id: 'gb-15',
    topic: 'Câu bị động',
    prompt: 'A new solar-powered library _____ in our district next year.',
    options: ['will build', 'will be built', 'built', 'is building'],
    correctIndex: 1,
    explanation: 'Thư viện "được xây dựng" ở tương lai ("next year") nên dùng bị động: will be built.',
  },
  {
    id: 'gb-16',
    topic: 'Giới từ',
    prompt: 'The heavy rain prevented the outdoor concert _____ starting on time.',
    options: ['from', 'of', 'off', 'against'],
    correctIndex: 0,
    explanation: 'Cấu trúc "prevent sb/sth from + V-ing" (ngăn cản ai/cái gì làm gì).',
  },
  {
    id: 'gb-17',
    topic: 'V-ing / to-V',
    prompt: 'Despite the difficult math problem, Khoa managed _____ it alone.',
    options: ['solving', 'solve', 'to solve', 'solved'],
    correctIndex: 2,
    explanation: 'Cấu trúc "manage + to-V" (xoay xở / thành công làm được việc khó): managed to solve.',
  },
  {
    id: 'gb-18',
    topic: 'Mệnh đề quan hệ',
    prompt: 'The documentary _____ we watched yesterday explained ocean currents clearly.',
    options: ['who', 'which', 'whose', 'where'],
    correctIndex: 1,
    explanation: '"The documentary" là danh từ chỉ vật làm tân ngữ nên dùng "which".',
  },
];

function deterministicShuffle<T>(items: T[], seedInput: number): T[] {
  const arr = [...items];
  let seed = (seedInput || 1) >>> 0;
  for (let i = arr.length - 1; i > 0; i -= 1) {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    const j = seed % (i + 1);
    const tmp = arr[i];
    arr[i] = arr[j];
    arr[j] = tmp;
  }
  return arr;
}

export function buildGrammarBombPool(
  questionBank: QuestionBankItem[],
  seed = Date.now(),
): GrammarBombQuestion[] {
  const fromBank: GrammarBombQuestion[] = [];
  const keys: ('A' | 'B' | 'C' | 'D')[] = ['A', 'B', 'C', 'D'];

  for (const q of questionBank) {
    if (q.type !== 'mcq' || !q.options || typeof q.answer !== 'string') continue;
    if (q.passage && q.passage.trim().length > 80) continue;
    if (q.prompt.trim().length > 180) continue;
    const isGrammarOrBlank =
      /_{2,}/.test(q.prompt) ||
      q.categoryTag === 'Ngữ pháp' ||
      /ngữ pháp|thì|mệnh đề|giới từ|tense|grammar|clause|gerund/i.test(q.topic);
    if (!isGrammarOrBlank) continue;

    const correctIdx = keys.indexOf(q.answer);
    if (correctIdx < 0) continue;
    const rawOpts = keys.map((k, idx) => ({
      text: (q.options?.[k] || '').trim(),
      isCorrect: idx === correctIdx,
    }));
    if (rawOpts.some((o) => !o.text)) continue;

    // Shuffle wire colors per run so the correct wire position varies naturally
    const shuffledOpts = deterministicShuffle(rawOpts, seed + fromBank.length * 29 + 11);
    fromBank.push({
      id: `gb-bank-${q.id}`,
      topic: q.topic || 'Ngữ pháp',
      prompt: q.prompt.trim(),
      options: [
        shuffledOpts[0].text,
        shuffledOpts[1].text,
        shuffledOpts[2].text,
        shuffledOpts[3].text,
      ],
      correctIndex: shuffledOpts.findIndex((o) => o.isCorrect),
      explanation:
        q.explanation || `Đáp án đúng là "${rawOpts[correctIdx].text}".`,
    });
  }

  // Shuffle options of curated questions too so wire colors never become predictable
  const shuffledCurated = CURATED_GRAMMAR_BOMB_QUESTIONS.map((q, idx) => {
    const tagged = q.options.map((text, optIdx) => ({
      text,
      isCorrect: optIdx === q.correctIndex,
    }));
    const mixed = deterministicShuffle(tagged, seed + idx * 43 + 7);
    return {
      ...q,
      options: [mixed[0].text, mixed[1].text, mixed[2].text, mixed[3].text] as [
        string,
        string,
        string,
        string,
      ],
      correctIndex: mixed.findIndex((o) => o.isCorrect),
    };
  });

  // Prioritize teacher/app grammar bank questions first, padded smoothly with curated fill-in-the-blank items
  const combined = [
    ...deterministicShuffle(fromBank, seed + 17),
    ...deterministicShuffle(shuffledCurated, seed + 53),
  ];

  // Deduplicate by normalized prompt
  const seen = new Set<string>();
  const unique: GrammarBombQuestion[] = [];
  for (const item of combined) {
    const key = item.prompt.toLowerCase().replace(/\s+/g, ' ').trim();
    if (seen.has(key)) continue;
    seen.add(key);
    unique.push(item);
  }
  return unique;
}
