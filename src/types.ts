export type Role = 'student' | 'teacher';

export type CognitiveLevel = 'nb' | 'th' | 'vd' | 'vdc';
export type QuestionType = 'mcq' | 'tf4';
export type AssignmentMode = 'homework' | 'practice' | 'exam';
export type MiniGameKind = 'quiz' | 'flip' | 'scramble' | 'speed';

export type StudentTab =
  | 'today'
  | 'path'
  | 'vocab'
  | 'pronunciation'
  | 'stories'
  | 'assignments'
  | 'arena'
  | 'games'
  | 'companion';

export type TeacherTab =
  | 'overview'
  | 'classes'
  | 'students'
  | 'bank'
  | 'matrix'
  | 'vocab_admin';

export interface ClassRoom {
  id: string;
  name: string;
  description: string;
  studentCount: number;
  avgScore: number;
  toneIndex: number;
}

export interface StudentRecord {
  id: string;
  name: string;
  username: string;
  classId: string;
  weeklyXp: number;
  streak: number;
  avgScore: number;
  companionSpecies: CompanionSpecies;
  companionStage: number;
  weakTopic: string;
  passwordSalt?: string;
  passwordHash?: string;
  accessKey?: string;
  issuedPassword?: string;
  createdAt?: number;
}

export interface TeacherAccount {
  name: string;
  username: string;
  passwordSalt: string;
  passwordHash: string;
  createdAt: number;
}

export interface AuthSession {
  role: Role;
  userId: string;
  name: string;
  username: string;
  classId?: string;
  bundleId?: string;
  loggedInAt: number;
}

export type GradeLevel = 'Khối 10' | 'Khối 11' | 'Khối 12';

export type QuestionCategoryTag =
  | 'Từ vựng'
  | 'Ngữ pháp'
  | 'Sắp xếp trật tự câu'
  | 'Đoạn văn';

export interface QuestionBankItem {
  id: string;
  subject: string;
  gradeLevel?: GradeLevel;
  topic: string;
  categoryTag?: QuestionCategoryTag;
  level: CognitiveLevel;
  type: QuestionType;
  passage?: string;
  prompt: string;
  options?: Record<'A' | 'B' | 'C' | 'D', string>;
  statements?: Record<'a' | 'b' | 'c' | 'd', string>;
  answer: 'A' | 'B' | 'C' | 'D' | Record<'a' | 'b' | 'c' | 'd', boolean>;
  explanation?: string;
  code?: string;
  createdAt: number;
}

export interface ExamMatrixRow {
  id: string;
  topic: string;
  level: CognitiveLevel;
  type: QuestionType;
  count: number;
  pointsPerQuestion: number;
}

export interface GeneratedExamQuestion extends QuestionBankItem {
  questionNumber: number;
  pointsPerQuestion: number;
  fromBank: boolean;
}

export interface Assignment {
  id: string;
  classId: string;
  title: string;
  instructions: string;
  mode: AssignmentMode;
  durationMinutes: number;
  dueDateLabel: string;
  questions: GeneratedExamQuestion[];
  rewardXp?: number;
  rewardCoins?: number;
  createdAt: number;
}

export type StudentAnswerMap = Record<
  string,
  'A' | 'B' | 'C' | 'D' | Partial<Record<'a' | 'b' | 'c' | 'd', boolean>>
>;

export interface QuestionGradeDetail {
  questionNumber: number;
  questionId: string;
  topic: string;
  level: CognitiveLevel;
  type: QuestionType;
  earned: number;
  maxPoints: number;
  correct: boolean;
}

export interface Submission {
  id: string;
  assignmentId: string;
  studentId: string;
  submittedAt: number;
  score: number;
  maxScore: number;
  earnedXp?: number;
  earnedCoins?: number;
  answers: StudentAnswerMap;
  details: QuestionGradeDetail[];
  teacherComment?: string;
}

export interface SyllablePart {
  text: string;
  stressed: boolean;
}

export interface VocabWord {
  id: string;
  setId: string;
  word: string;
  ipa: string;
  syllables: SyllablePart[];
  meaning: string;
  example: string;
  tip?: string;
}

export interface VocabSet {
  id: string;
  title: string;
  topic: string;
  partName: string;
  hue: number;
  sortOrder: number;
  words: VocabWord[];
}

export interface VocabProgress {
  wordId: string;
  box: number; // 0 = mới, 1 = hay quên, 2 = đang học, 3 = nhớ tốt, 4 = thành thạo
  correctCount: number;
  wrongCount: number;
  dueAt: number;
  lastAt: number;
}

export interface PathNodeRecord {
  key: string; // `${setId}:${nodeIndex}`
  stars: number; // 1..3
  bestAcc: number;
  plays: number;
}

export interface StoryLine {
  speaker?: string;
  speakerIndex?: number;
  en: string;
  vi: string;
}

export interface StoryQuiz {
  prompt: string;
  options: string[];
  answerIndex: number;
}

export interface Story {
  id: string;
  title: string;
  level: 'A1' | 'A2' | 'B1';
  kind: 'story' | 'dialogue';
  summary: string;
  lines: StoryLine[];
  glossary: Record<string, { ipa: string; meaning: string; base?: string }>;
  quiz: StoryQuiz[];
}

export interface MistakeRecord {
  id: string;
  kind: 'question' | 'word';
  refId: string;
  topic: string;
  prompt: string;
  correctAnswerLabel: string;
  explanation?: string;
  wrongCount: number;
  resolved: boolean;
  lastMissedAt: number;
}

export interface DailyQuest {
  id: string;
  title: string;
  description: string;
  target: number;
  progress: number;
  rewardCoins: number;
  claimed: boolean;
  kind: 'xp' | 'lesson' | 'pronunciation' | 'clinic';
}

export type CompanionSpecies = 'hoalan' | 'thuyquy' | 'mochac' | 'kimmieu';
export type EggTier = 'bronze' | 'silver' | 'gold';

export interface CompanionOwned {
  id: string;
  species: CompanionSpecies;
  nickname: string;
  xp: number;
  isPartner: boolean;
  shiny?: boolean;
  hatchedAt: number;
}

export interface IncubatorEgg {
  id: string;
  tier: EggTier;
  needXp: number;
  progressXp: number;
  status: 'incubating' | 'ready' | 'hatched';
}

export interface ShopItem {
  id: string;
  name: string;
  description: string;
  category: 'accessory' | 'habitat' | 'egg' | 'freeze';
  price: number;
  eggTier?: EggTier;
}

export interface Announcement {
  id: string;
  classId: string | null;
  title: string;
  body: string;
  pinned: boolean;
  createdAt: number;
}

export interface AppState {
  role: Role;
  studentName: string;
  studentClassId: string;
  xpToday: number;
  dailyGoal: number;
  totalXp: number;
  coins: number;
  streakDays: number;
  weekActivity: boolean[]; // Mon..Sun
  streakFreezes: number;
  classes: ClassRoom[];
  students: StudentRecord[];
  questionBank: QuestionBankItem[];
  assignments: Assignment[];
  submissions: Submission[];
  vocabSets: VocabSet[];
  vocabProgress: Record<string, VocabProgress>;
  pathProgress: Record<string, PathNodeRecord>;
  storiesRead: Record<string, { best: number; total: number }>;
  mistakes: MistakeRecord[];
  quests: DailyQuest[];
  chestClaimed: boolean;
  companions: CompanionOwned[];
  activeEgg: IncubatorEgg | null;
  ownedShopIds: string[];
  equippedAccessory: string | null;
  equippedHabitat: string;
  announcements: Announcement[];
  pronunciationCompleted: number;
  savedWordIds: string[];
  teacherAccount: TeacherAccount | null;
  questionTopics: string[];
  hiddenQuestionTopics?: string[];
  questionTopicGrades?: Record<string, GradeLevel[]>;
}
