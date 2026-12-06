import { useEffect, useState } from 'react';
import {
  BookMarked,
  BookOpen,
  ClipboardCheck,
  Coins,
  Database,
  Flame,
  FolderKanban,
  GraduationCap,
  Home,
  LayoutGrid,
  LogOut,
  Map as MapIcon,
  Mic,
  Moon,
  RotateCcw,
  Sparkles,
  Sun,
  Swords,
  Table2,
  Users,
  Volume2,
  VolumeX,
} from 'lucide-react';
import type {
  AppState,
  Assignment,
  AuthSession,
  ClassRoom,
  CompanionOwned,
  CompanionSpecies,
  MistakeRecord,
  QuestionBankItem,
  ShopItem,
  StudentRecord,
  StudentTab,
  Submission,
  TeacherAccount,
  TeacherTab,
  VocabSet,
  VocabWord,
} from './types';
import { COMPANION_CATALOG, createInitialState } from './data/seed';
import { removeStudentsByIds } from './lib/accounts';
import {
  advanceEggProgress,
  foldVietnamese,
  formatCorrectAnswer,
  updateVocabBox,
} from './lib/engine';
import { isSoundEnabled, setSoundEnabled, sfx } from './lib/audio';
import { AuthPortalView } from './components/AuthPortalView';
import { StudentTodayView } from './components/StudentTodayView';
import { LearningPathView } from './components/LearningPathView';
import { VocabNotebookView } from './components/VocabNotebookView';
import { PronunciationLabView } from './components/PronunciationLabView';
import { StoriesView } from './components/StoriesView';
import { AssignmentsView } from './components/AssignmentsView';
import { ClassArenaView } from './components/ClassArenaView';
import { CompanionSanctuaryView } from './components/CompanionSanctuaryView';
import { TeacherDashboardView } from './components/TeacherDashboardView';
import { TeacherBankView } from './components/TeacherBankView';
import { TeacherMatrixView } from './components/TeacherMatrixView';
import { TeacherVocabAdminView } from './components/TeacherVocabAdminView';
import { TeacherStudentsView } from './components/TeacherStudentsView';
import { TeacherClassesView } from './components/TeacherClassesView';

const STORAGE_KEY = 'so-tay-anh-ngu-v1';
const THEME_KEY = 'so-tay-anh-ngu-theme';

const STUDENT_NAV: { id: StudentTab; label: string; shortLabel: string; icon: typeof Home }[] = [
  { id: 'today', label: 'Học hôm nay', shortLabel: 'Hôm nay', icon: Home },
  { id: 'path', label: 'Bản đồ lộ trình', shortLabel: 'Bản đồ', icon: MapIcon },
  { id: 'pronunciation', label: 'Phòng Lab Phát Âm', shortLabel: 'Phát âm', icon: Mic },
  { id: 'vocab', label: 'Sổ từ & Flashcard', shortLabel: 'Sổ từ', icon: BookMarked },
  { id: 'stories', label: 'Truyện đọc hiểu', shortLabel: 'Truyện', icon: BookOpen },
  { id: 'assignments', label: 'Bài tập & Kiểm tra', shortLabel: 'Bài tập', icon: ClipboardCheck },
  { id: 'arena', label: 'Đấu trường lớp', shortLabel: 'Đấu trường', icon: Swords },
  { id: 'companion', label: 'Vườn Linh Thú', shortLabel: 'Linh thú', icon: Sparkles },
];

const TEACHER_NAV: { id: TeacherTab; label: string; shortLabel: string; icon: typeof Home }[] = [
  { id: 'overview', label: 'Tổng quan & Lỗ hổng', shortLabel: 'Tổng quan', icon: LayoutGrid },
  { id: 'classes', label: 'Quản lý lớp học', shortLabel: 'Lớp học', icon: FolderKanban },
  { id: 'students', label: 'Tài khoản học viên', shortLabel: 'Học viên', icon: Users },
  { id: 'bank', label: 'Ngân hàng câu hỏi', shortLabel: 'Ngân hàng', icon: Database },
  { id: 'matrix', label: 'Ma trận sinh đề', shortLabel: 'Ma trận', icon: Table2 },
  { id: 'vocab_admin', label: 'Quản trị từ vựng', shortLabel: 'Từ vựng', icon: BookMarked },
];

function loadSavedState(): AppState {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return createInitialState();
    const parsed = JSON.parse(raw) as Partial<AppState>;
    const seed = createInitialState();
    return { ...seed, ...parsed };
  } catch {
    return createInitialState();
  }
}

export default function App() {
  const [state, setState] = useState<AppState>(() => loadSavedState());
  const [session, setSession] = useState<AuthSession | null>(null);
  const [studentTab, setStudentTab] = useState<StudentTab>('today');
  const [teacherTab, setTeacherTab] = useState<TeacherTab>('overview');
  const [matrixPresetTopic, setMatrixPresetTopic] = useState<string | null>(null);
  const [darkMode, setDarkMode] = useState<boolean>(() => {
    try {
      return window.localStorage.getItem(THEME_KEY) === 'dark';
    } catch {
      return false;
    }
  });
  const [muted, setMuted] = useState<boolean>(() => !isSoundEnabled());
  const [resetConfirm, setResetConfirm] = useState(false);

  // Sync dark mode class on <html>
  useEffect(() => {
    document.documentElement.classList.toggle('dark', darkMode);
    try {
      window.localStorage.setItem(THEME_KEY, darkMode ? 'dark' : 'light');
    } catch {
      // ignore
    }
  }, [darkMode]);

  // Persist app state to localStorage
  useEffect(() => {
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    } catch {
      // ignore quota errors
    }
  }, [state]);

  // Helper to apply XP & Coins + warm egg + level up partner + advance XP quest
  const applyReward = (
    prev: AppState,
    xpDelta: number,
    coinsDelta: number,
    questKind?: 'lesson' | 'pronunciation' | 'clinic',
  ): AppState => {
    const nextXpToday = prev.xpToday + xpDelta;
    const nextTotalXp = prev.totalXp + xpDelta;
    const nextWeek = [...prev.weekActivity];
    if (xpDelta > 0) nextWeek[6] = true;

    const nextCompanions = prev.companions.map((c) =>
      c.isPartner ? { ...c, xp: c.xp + xpDelta } : c,
    );

    const nextQuests = prev.quests.map((q) => {
      if (q.kind === 'xp') {
        return { ...q, progress: Math.min(q.target, nextXpToday) };
      }
      if (questKind && q.kind === questKind) {
        return { ...q, progress: Math.min(q.target, q.progress + 1) };
      }
      return q;
    });

    return {
      ...prev,
      xpToday: nextXpToday,
      totalXp: nextTotalXp,
      coins: prev.coins + coinsDelta,
      weekActivity: nextWeek,
      companions: nextCompanions,
      activeEgg: advanceEggProgress(prev.activeEgg, xpDelta),
      quests: nextQuests,
    };
  };

  const handleLoginSuccess = (nextSession: AuthSession) => {
    setSession(nextSession);
    if (nextSession.role === 'student') {
      setStudentTab('today');
      setState((prev) => ({
        ...prev,
        role: 'student',
        studentName: nextSession.name,
        studentClassId: nextSession.classId || prev.studentClassId,
      }));
    } else {
      setTeacherTab('overview');
      setState((prev) => ({ ...prev, role: 'teacher' }));
    }
  };

  const handleLogout = () => {
    sfx.pop();
    setSession(null);
    setResetConfirm(false);
  };

  const handleSetupTeacher = (account: TeacherAccount) => {
    setState((prev) => ({ ...prev, teacherAccount: account }));
  };

  const handleResetTeacherAccount = () => {
    setState((prev) => ({ ...prev, teacherAccount: null }));
  };

  const handleToggleSound = () => {
    const nextMuted = !muted;
    setMuted(nextMuted);
    setSoundEnabled(!nextMuted);
  };

  const handleResetDemo = () => {
    const fresh = createInitialState();
    setState((prev) => ({ ...fresh, teacherAccount: prev.teacherAccount }));
    setStudentTab('today');
    setTeacherTab('overview');
    setResetConfirm(false);
    sfx.pop();
  };

  /* Student Handlers */
  const handleResolveMistake = (mistakeId: string) => {
    setState((prev) => {
      const updated = {
        ...prev,
        mistakes: prev.mistakes.map((m) => (m.id === mistakeId ? { ...m, resolved: true } : m)),
      };
      return applyReward(updated, 15, 5, 'clinic');
    });
  };

  const handleClaimQuest = (questId: string) => {
    setState((prev) => {
      const target = prev.quests.find((q) => q.id === questId);
      if (!target || target.claimed || target.progress < target.target) return prev;
      return {
        ...prev,
        coins: prev.coins + target.rewardCoins,
        quests: prev.quests.map((q) => (q.id === questId ? { ...q, claimed: true } : q)),
      };
    });
  };

  const handleClaimChest = () => {
    setState((prev) => {
      if (prev.chestClaimed) return prev;
      return { ...prev, coins: prev.coins + 50, chestClaimed: true };
    });
  };

  const handleCompletePathNode = (payload: {
    nodeKey: string;
    stars: number;
    accuracy: number;
    xp: number;
    coins: number;
    wordResults: { wordId: string; correct: boolean }[];
  }) => {
    setState((prev) => {
      const existing = prev.pathProgress[payload.nodeKey];
      const nextVocab = { ...prev.vocabProgress };
      const nextMistakes = [...prev.mistakes];

      for (const wr of payload.wordResults) {
        nextVocab[wr.wordId] = updateVocabBox(nextVocab[wr.wordId], wr.wordId, wr.correct);
        if (!wr.correct) {
          const allWords = prev.vocabSets.flatMap((s) => s.words);
          const wordObj = allWords.find((w) => w.id === wr.wordId);
          if (wordObj) {
            const idx = nextMistakes.findIndex((m) => m.refId === wordObj.id);
            if (idx >= 0) {
              nextMistakes[idx] = {
                ...nextMistakes[idx],
                wrongCount: nextMistakes[idx].wrongCount + 1,
                resolved: false,
                lastMissedAt: Date.now(),
              };
            } else {
              nextMistakes.unshift({
                id: `m-w-${Date.now()}-${wordObj.id}`,
                kind: 'word',
                refId: wordObj.id,
                topic: 'Vocabulary & Collocations',
                prompt: `Từ tiếng Anh mang nghĩa "${wordObj.meaning}" (${wordObj.ipa})?`,
                correctAnswerLabel: wordObj.word,
                explanation: wordObj.example,
                wrongCount: 1,
                resolved: false,
                lastMissedAt: Date.now(),
              });
            }
          }
        }
      }

      const nextState: AppState = {
        ...prev,
        vocabProgress: nextVocab,
        mistakes: nextMistakes,
        pathProgress: {
          ...prev.pathProgress,
          [payload.nodeKey]: {
            key: payload.nodeKey,
            stars: Math.max(existing?.stars ?? 0, payload.stars),
            bestAcc: Math.max(existing?.bestAcc ?? 0, payload.accuracy),
            plays: (existing?.plays ?? 0) + 1,
          },
        },
      };
      return applyReward(nextState, payload.xp, payload.coins, 'lesson');
    });
  };

  const handleRateVocabWord = (wordId: string, correct: boolean) => {
    setState((prev) => {
      const updated: AppState = {
        ...prev,
        vocabProgress: {
          ...prev.vocabProgress,
          [wordId]: updateVocabBox(prev.vocabProgress[wordId], wordId, correct),
        },
      };
      return correct ? applyReward(updated, 5, 2) : updated;
    });
  };

  const handleToggleSaveWord = (wordId: string) => {
    setState((prev) => {
      const exists = prev.savedWordIds.includes(wordId);
      return {
        ...prev,
        savedWordIds: exists
          ? prev.savedWordIds.filter((id) => id !== wordId)
          : [...prev.savedWordIds, wordId],
      };
    });
  };

  const handlePronunciationScored = (_wordId: string, score: number) => {
    setState((prev) => {
      const updated = {
        ...prev,
        pronunciationCompleted: prev.pronunciationCompleted + 1,
      };
      return applyReward(updated, score >= 85 ? 15 : 10, 5, 'pronunciation');
    });
  };

  const handleCompleteStoryQuiz = (storyId: string, correct: number, total: number) => {
    setState((prev) => {
      const prevRec = prev.storiesRead[storyId];
      const updated: AppState = {
        ...prev,
        storiesRead: {
          ...prev.storiesRead,
          [storyId]: { best: Math.max(prevRec?.best ?? 0, correct), total },
        },
      };
      return applyReward(updated, 20, 8);
    });
  };

  const handleSubmitAssignment = (submission: Submission, missedQuestions: Assignment['questions']) => {
    setState((prev) => {
      const nextMistakes: MistakeRecord[] = [...prev.mistakes];
      for (const mq of missedQuestions) {
        const existingIdx = nextMistakes.findIndex((m) => m.refId === mq.id);
        if (existingIdx >= 0) {
          nextMistakes[existingIdx] = {
            ...nextMistakes[existingIdx],
            wrongCount: nextMistakes[existingIdx].wrongCount + 1,
            resolved: false,
            lastMissedAt: Date.now(),
          };
        } else {
          nextMistakes.unshift({
            id: `m-q-${Date.now()}-${mq.id}`,
            kind: 'question',
            refId: mq.id,
            topic: mq.topic,
            prompt: mq.prompt,
            correctAnswerLabel: formatCorrectAnswer(mq),
            explanation: mq.explanation,
            wrongCount: 1,
            resolved: false,
            lastMissedAt: Date.now(),
          });
        }
      }

      const updated: AppState = {
        ...prev,
        submissions: [...prev.submissions, submission],
        mistakes: nextMistakes,
      };
      const earnedXp = Math.max(15, Math.round(submission.score * 4));
      return applyReward(updated, earnedXp, 12);
    });
  };

  const handleFinishArena = (xp: number, coins: number) => {
    setState((prev) => applyReward(prev, xp, coins));
  };

  const handleSelectPartner = (companionId: string) => {
    setState((prev) => ({
      ...prev,
      companions: prev.companions.map((c) => ({ ...c, isPartner: c.id === companionId })),
    }));
  };

  const handleBuyOrEquipItem = (item: ShopItem) => {
    setState((prev) => {
      const owned = prev.ownedShopIds.includes(item.id);
      if (owned && item.category === 'accessory') {
        return { ...prev, equippedAccessory: item.id };
      }
      if (owned && item.category === 'habitat') {
        return { ...prev, equippedHabitat: item.id };
      }
      if (prev.coins < item.price) return prev;

      if (item.category === 'freeze') {
        return {
          ...prev,
          coins: prev.coins - item.price,
          streakFreezes: prev.streakFreezes + 1,
        };
      }
      if (item.category === 'egg' && item.eggTier) {
        const needMap = { bronze: 60, silver: 100, gold: 140 };
        return {
          ...prev,
          coins: prev.coins - item.price,
          activeEgg: {
            id: `egg-${Date.now()}`,
            tier: item.eggTier,
            needXp: needMap[item.eggTier],
            progressXp: 0,
            status: 'incubating',
          },
        };
      }
      return {
        ...prev,
        coins: prev.coins - item.price,
        ownedShopIds: [...prev.ownedShopIds, item.id],
        equippedAccessory: item.category === 'accessory' ? item.id : prev.equippedAccessory,
        equippedHabitat: item.category === 'habitat' ? item.id : prev.equippedHabitat,
      };
    });
  };

  const handleHatchEgg = (): CompanionOwned | null => {
    if (!state.activeEgg || state.activeEgg.status !== 'ready') return null;
    const allSpecies: CompanionSpecies[] = ['mochac', 'kimmieu', 'thuyquy', 'hoalan'];
    const unowned = allSpecies.filter((sp) => !state.companions.some((c) => c.species === sp));
    const chosenSpecies = unowned[0] || allSpecies[state.companions.length % allSpecies.length];
    const isShiny = state.activeEgg.tier === 'gold' || state.activeEgg.tier === 'silver';
    const created: CompanionOwned = {
      id: `comp-${Date.now()}`,
      species: chosenSpecies,
      nickname: COMPANION_CATALOG[chosenSpecies].name,
      xp: 0,
      isPartner: false,
      shiny: isShiny,
      hatchedAt: Date.now(),
    };
    setState((prev) => ({
      ...prev,
      companions: [...prev.companions, created],
      activeEgg: null,
    }));
    return created;
  };

  const handleWarmEggBonus = () => {
    setState((prev) => ({
      ...prev,
      activeEgg: advanceEggProgress(prev.activeEgg, 25),
    }));
  };

  /* Teacher Handlers */
  const handleAddQuestion = (q: QuestionBankItem) => {
    setState((prev) => {
      const hasTopic = prev.questionTopics.some(
        (t) => foldVietnamese(t) === foldVietnamese(q.topic),
      );
      return {
        ...prev,
        questionBank: [q, ...prev.questionBank],
        questionTopics: hasTopic ? prev.questionTopics : [...prev.questionTopics, q.topic],
      };
    });
  };

  const handleDeleteQuestion = (id: string) => {
    setState((prev) => ({
      ...prev,
      questionBank: prev.questionBank.filter((q) => q.id !== id),
    }));
  };

  const handleAddTopic = (topic: string) => {
    const clean = topic.trim();
    if (!clean) return;
    setState((prev) => {
      if (prev.questionTopics.some((t) => foldVietnamese(t) === foldVietnamese(clean))) {
        return prev;
      }
      return {
        ...prev,
        questionTopics: [...prev.questionTopics, clean],
      };
    });
  };

  const handleAssignTopicToQuestions = (questionIds: string[], topic: string) => {
    const idSet = new Set(questionIds);
    const cleanTopic = topic.trim();
    if (!cleanTopic || idSet.size === 0) return;
    setState((prev) => {
      const hasTopic = prev.questionTopics.some(
        (t) => foldVietnamese(t) === foldVietnamese(cleanTopic),
      );
      return {
        ...prev,
        questionTopics: hasTopic ? prev.questionTopics : [...prev.questionTopics, cleanTopic],
        questionBank: prev.questionBank.map((q) =>
          idSet.has(q.id) ? { ...q, topic: cleanTopic } : q,
        ),
      };
    });
  };

  const handlePublishAssignment = (asg: Assignment) => {
    setState((prev) => ({
      ...prev,
      assignments: [asg, ...prev.assignments],
    }));
  };

  const handleAddVocabWord = (setId: string, word: VocabWord) => {
    setState((prev) => ({
      ...prev,
      vocabSets: prev.vocabSets.map((s) =>
        s.id === setId ? { ...s, words: [...s.words, word] } : s,
      ),
    }));
  };

  const handleImportVocabWords = (setId: string, words: VocabWord[]) => {
    if (!words.length) return;
    setState((prev) => ({
      ...prev,
      vocabSets: prev.vocabSets.map((s) =>
        s.id === setId ? { ...s, words: [...s.words, ...words] } : s,
      ),
    }));
  };

  const handleCreateVocabSet = (newSet: VocabSet) => {
    setState((prev) => ({
      ...prev,
      vocabSets: [...prev.vocabSets, newSet],
    }));
  };

  const handleDeleteVocabWord = (setId: string, wordId: string) => {
    setState((prev) => ({
      ...prev,
      vocabSets: prev.vocabSets.map((s) =>
        s.id === setId ? { ...s, words: s.words.filter((w) => w.id !== wordId) } : s,
      ),
    }));
  };

  const handlePublishAnnouncement = (title: string, body: string, classId: string | null) => {
    setState((prev) => ({
      ...prev,
      announcements: [
        { id: `ann-${Date.now()}`, classId, title, body, pinned: false, createdAt: Date.now() },
        ...prev.announcements,
      ],
    }));
  };

  const handleCreateClass = (cls: ClassRoom) => {
    setState((prev) => ({
      ...prev,
      classes: [...prev.classes, cls],
    }));
  };

  const handleDeleteClass = (classId: string, deleteStudentsToo: boolean) => {
    setState((prev) => {
      const remainingClasses = prev.classes.filter((c) => c.id !== classId);
      if (!remainingClasses.length) return prev;
      const fallbackClassId = remainingClasses[0].id;
      const nextStudents = deleteStudentsToo
        ? prev.students.filter((s) => s.classId !== classId)
        : prev.students.map((s) => (s.classId === classId ? { ...s, classId: fallbackClassId } : s));
      return {
        ...prev,
        students: nextStudents,
        classes: remainingClasses.map((cls) => ({
          ...cls,
          studentCount: nextStudents.filter((s) => s.classId === cls.id).length,
        })),
      };
    });
  };

  const handleMoveStudentToClass = (studentId: string, targetClassId: string) => {
    setState((prev) => {
      const nextStudents = prev.students.map((s) =>
        s.id === studentId ? { ...s, classId: targetClassId } : s,
      );
      return {
        ...prev,
        students: nextStudents,
        classes: prev.classes.map((cls) => ({
          ...cls,
          studentCount: nextStudents.filter((s) => s.classId === cls.id).length,
        })),
      };
    });
  };

  const handleAddStudents = (newStudents: StudentRecord[], newClasses: ClassRoom[]) => {
    setState((prev) => {
      const mergedClasses = [...prev.classes, ...newClasses];
      const mergedStudents = [...newStudents, ...prev.students];
      return {
        ...prev,
        classes: mergedClasses.map((cls) => ({
          ...cls,
          studentCount: mergedStudents.filter((s) => s.classId === cls.id).length,
        })),
        students: mergedStudents,
      };
    });
  };

  const handleDeleteStudents = (ids: string[]) => {
    const removeSet = new Set(ids);
    setState((prev) => {
      const remaining = removeStudentsByIds(prev.students, removeSet);
      return {
        ...prev,
        students: remaining,
        classes: prev.classes.map((cls) => ({
          ...cls,
          studentCount: remaining.filter((s) => s.classId === cls.id).length,
        })),
      };
    });
  };

  const handleUpdateStudentPassword = (studentId: string, salt: string, hash: string) => {
    setState((prev) => ({
      ...prev,
      students: prev.students.map((s) =>
        s.id === studentId ? { ...s, passwordSalt: salt, passwordHash: hash } : s,
      ),
    }));
  };

  // Show dual Teacher/Student login portal when not authenticated
  if (!session) {
    return (
      <AuthPortalView
        state={state}
        darkMode={darkMode}
        onToggleDark={() => setDarkMode((d) => !d)}
        onSetupTeacher={handleSetupTeacher}
        onResetTeacherAccount={handleResetTeacherAccount}
        onLoginSuccess={handleLoginSuccess}
      />
    );
  }

  const activeRole = session.role;
  const unresolvedCount = state.mistakes.filter((m) => !m.resolved).length;
  const activeNavLabel =
    activeRole === 'student'
      ? STUDENT_NAV.find((n) => n.id === studentTab)?.label
      : TEACHER_NAV.find((n) => n.id === teacherTab)?.label;

  return (
    <div className="min-h-screen bg-[#F7F6F2] text-slate-900 dark:bg-[#0D1117] dark:text-slate-100">
      <div className="mx-auto flex min-h-screen max-w-[1440px]">
        {/* Desktop Sidebar */}
        <aside className="hidden w-64 shrink-0 flex-col justify-between border-r border-slate-200/80 bg-white px-4 py-5 lg:flex dark:border-slate-800 dark:bg-[#161B22]">
          <div>
            {/* Brand Wordmark */}
            <div className="flex items-center gap-2.5 px-2 pb-5">
              <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-blue-600 text-white">
                <GraduationCap className="h-5 w-5" />
              </div>
              <div className="min-w-0">
                <p className="truncate text-sm font-extrabold tracking-tight text-slate-900 dark:text-white">
                  Sổ Tay Anh Ngữ
                </p>
                <p className="truncate text-[11px] font-medium text-slate-500 dark:text-slate-400">
                  Lớp Học Thông Minh
                </p>
              </div>
            </div>

            {/* Navigation */}
            <nav aria-label="Điều hướng chính" className="space-y-1">
              {activeRole === 'student'
                ? STUDENT_NAV.map((item) => {
                    const Icon = item.icon;
                    const active = studentTab === item.id;
                    return (
                      <button
                        key={item.id}
                        type="button"
                        onClick={() => setStudentTab(item.id)}
                        className={`flex w-full items-center justify-between rounded-xl px-3 py-2.5 text-sm font-bold transition ${
                          active
                            ? 'bg-blue-600 text-white'
                            : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-white'
                        }`}
                      >
                        <span className="flex items-center gap-2.5">
                          <Icon className="h-4 w-4" />
                          {item.label}
                        </span>
                        {item.id === 'today' && unresolvedCount > 0 && (
                          <span
                            className={`font-mono-num text-xs font-extrabold ${
                              active ? 'text-blue-100' : 'text-rose-600 dark:text-rose-400'
                            }`}
                          >
                            {unresolvedCount}
                          </span>
                        )}
                      </button>
                    );
                  })
                : TEACHER_NAV.map((item) => {
                    const Icon = item.icon;
                    const active = teacherTab === item.id;
                    return (
                      <button
                        key={item.id}
                        type="button"
                        onClick={() => setTeacherTab(item.id)}
                        className={`flex w-full items-center gap-2.5 rounded-xl px-3 py-2.5 text-sm font-bold transition ${
                          active
                            ? 'bg-blue-600 text-white'
                            : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-white'
                        }`}
                      >
                        <Icon className="h-4 w-4" />
                        {item.label}
                      </button>
                    );
                  })}
            </nav>
          </div>

          {/* Sidebar Footer: Reset Demo */}
          <div className="border-t border-slate-100 pt-4 dark:border-slate-800">
            {resetConfirm ? (
              <div className="space-y-2 rounded-xl bg-slate-50 p-3 dark:bg-slate-900">
                <p className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                  Khôi phục dữ liệu mẫu ban đầu?
                </p>
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={handleResetDemo}
                    className="flex-1 rounded-lg bg-rose-600 py-1.5 text-xs font-bold text-white hover:bg-rose-700"
                  >
                    Đồng ý
                  </button>
                  <button
                    type="button"
                    onClick={() => setResetConfirm(false)}
                    className="flex-1 rounded-lg border border-slate-200 py-1.5 text-xs font-bold text-slate-600 dark:border-slate-700 dark:text-slate-300"
                  >
                    Hủy
                  </button>
                </div>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => setResetConfirm(true)}
                className="flex w-full items-center gap-2 rounded-xl px-3 py-2 text-xs font-semibold text-slate-500 hover:bg-slate-100 hover:text-slate-800 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-slate-200"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                Khôi phục dữ liệu mẫu
              </button>
            )}
          </div>
        </aside>

        {/* Main Content Column */}
        <div className="flex min-w-0 flex-1 flex-col">
          {/* Top Bar (Single-line, clean, obeys Top Bar Contract) */}
          <header className="sticky top-0 z-30 flex h-16 items-center justify-between gap-2 border-b border-slate-200/80 bg-white/90 px-3 backdrop-blur-sm sm:gap-3 sm:px-6 dark:border-slate-800 dark:bg-[#161B22]/90">
            <div className="flex min-w-0 items-center gap-2">
              <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-blue-600 text-white lg:hidden">
                <GraduationCap className="h-4 w-4" />
              </div>
              <p className="truncate text-sm font-extrabold text-slate-900 dark:text-white">
                {activeNavLabel}
              </p>
            </div>

            <div className="flex shrink-0 items-center gap-1.5 sm:gap-2.5">
              {/* Student Quick Counters */}
              {activeRole === 'student' && (
                <div className="hidden items-center gap-3 pr-2 text-xs font-extrabold md:flex">
                  <span className="font-mono-num inline-flex items-center gap-1 text-amber-600 dark:text-amber-400">
                    <Flame className="h-4 w-4" />
                    {state.streakDays}
                  </span>
                  <span className="font-mono-num inline-flex items-center gap-1 text-slate-700 dark:text-slate-200">
                    <Coins className="h-4 w-4 text-amber-500" />
                    {state.coins}
                  </span>
                </div>
              )}

              {/* Active Session Identity (Strict Role Isolation) */}
              <div className="hidden items-center gap-2 border-r border-slate-200 pr-2.5 text-xs sm:flex dark:border-slate-700">
                <span
                  className={`font-extrabold ${
                    activeRole === 'teacher'
                      ? 'text-emerald-700 dark:text-emerald-400'
                      : 'text-blue-600 dark:text-blue-400'
                  }`}
                >
                  {activeRole === 'teacher' ? 'Phiên Giáo viên' : 'Phiên Học sinh'}
                </span>
                <span className="text-slate-400">·</span>
                <span className="max-w-[140px] truncate font-bold text-slate-800 dark:text-slate-200">
                  {session.name}
                </span>
              </div>

              <button
                type="button"
                aria-label={muted ? 'Bật âm thanh hiệu ứng' : 'Tắt âm thanh hiệu ứng'}
                onClick={handleToggleSound}
                className="hidden h-9 w-9 items-center justify-center rounded-xl border border-slate-200 text-slate-600 hover:bg-slate-100 sm:flex dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
              >
                {muted ? <VolumeX className="h-4 w-4" /> : <Volume2 className="h-4 w-4" />}
              </button>

              <button
                type="button"
                aria-label={darkMode ? 'Chuyển sang giao diện sáng' : 'Chuyển sang giao diện tối'}
                onClick={() => setDarkMode((d) => !d)}
                className="flex h-8 w-8 items-center justify-center rounded-xl border border-slate-200 text-slate-600 hover:bg-slate-100 sm:h-9 sm:w-9 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
              >
                {darkMode ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
              </button>

              <button
                type="button"
                onClick={handleLogout}
                className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-bold text-slate-700 transition hover:border-rose-300 hover:bg-rose-50 hover:text-rose-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:border-rose-800 dark:hover:bg-rose-950/60 dark:hover:text-rose-300"
              >
                <LogOut className="h-3.5 w-3.5" />
                <span>Đăng xuất</span>
              </button>
            </div>
          </header>

          {/* Main Workspace */}
          <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-6 pb-24 sm:px-6 lg:pb-10">
            {activeRole === 'student' ? (
              <>
                {studentTab === 'today' && (
                  <StudentTodayView
                    state={state}
                    onNavigate={setStudentTab}
                    onResolveMistake={handleResolveMistake}
                    onClaimQuest={handleClaimQuest}
                    onClaimChest={handleClaimChest}
                    onDailyGoalChange={(goal) => setState((prev) => ({ ...prev, dailyGoal: goal }))}
                  />
                )}
                {studentTab === 'path' && (
                  <LearningPathView state={state} onCompleteNode={handleCompletePathNode} />
                )}
                {studentTab === 'vocab' && (
                  <VocabNotebookView
                    state={state}
                    onRateWord={handleRateVocabWord}
                    onToggleSaveWord={handleToggleSaveWord}
                  />
                )}
                {studentTab === 'pronunciation' && (
                  <PronunciationLabView
                    state={state}
                    onPronunciationScored={handlePronunciationScored}
                  />
                )}
                {studentTab === 'stories' && (
                  <StoriesView state={state} onCompleteStoryQuiz={handleCompleteStoryQuiz} />
                )}
                {studentTab === 'assignments' && (
                  <AssignmentsView state={state} onSubmitAssignment={handleSubmitAssignment} />
                )}
                {studentTab === 'arena' && (
                  <ClassArenaView state={state} onFinishArena={handleFinishArena} />
                )}
                {studentTab === 'companion' && (
                  <CompanionSanctuaryView
                    state={state}
                    onSelectPartner={handleSelectPartner}
                    onBuyOrEquipItem={handleBuyOrEquipItem}
                    onHatchEgg={handleHatchEgg}
                    onWarmEggBonus={handleWarmEggBonus}
                  />
                )}
              </>
            ) : (
              <>
                {teacherTab === 'overview' && (
                  <TeacherDashboardView
                    state={state}
                    mode="overview"
                    onCreateRemedialExam={(topic) => {
                      setMatrixPresetTopic(topic);
                      setTeacherTab('matrix');
                    }}
                    onPublishAnnouncement={handlePublishAnnouncement}
                  />
                )}
                {teacherTab === 'classes' && (
                  <TeacherClassesView
                    state={state}
                    onCreateClass={handleCreateClass}
                    onDeleteClass={handleDeleteClass}
                    onAddStudents={handleAddStudents}
                    onDeleteStudents={handleDeleteStudents}
                    onMoveStudentToClass={handleMoveStudentToClass}
                    onUpdateStudentPassword={handleUpdateStudentPassword}
                    onOpenBulkImport={() => setTeacherTab('students')}
                  />
                )}
                {teacherTab === 'bank' && (
                  <TeacherBankView
                    state={state}
                    onAddQuestion={handleAddQuestion}
                    onDeleteQuestion={handleDeleteQuestion}
                    onAddTopic={handleAddTopic}
                    onAssignTopicToQuestions={handleAssignTopicToQuestions}
                    onCreateMatrixForTopic={(topic) => {
                      setMatrixPresetTopic(topic);
                      setTeacherTab('matrix');
                    }}
                  />
                )}
                {teacherTab === 'matrix' && (
                  <TeacherMatrixView
                    state={state}
                    presetTopic={matrixPresetTopic}
                    onClearPreset={() => setMatrixPresetTopic(null)}
                    onPublishAssignment={handlePublishAssignment}
                  />
                )}
                {teacherTab === 'vocab_admin' && (
                  <TeacherVocabAdminView
                    state={state}
                    onAddVocabWord={handleAddVocabWord}
                    onImportVocabWords={handleImportVocabWords}
                    onCreateVocabSet={handleCreateVocabSet}
                    onDeleteVocabWord={handleDeleteVocabWord}
                  />
                )}
                {teacherTab === 'students' && (
                  <TeacherStudentsView
                    state={state}
                    onCreateRemedialExam={(topic) => {
                      setMatrixPresetTopic(topic);
                      setTeacherTab('matrix');
                    }}
                    onAddStudents={handleAddStudents}
                    onDeleteStudents={handleDeleteStudents}
                    onUpdateStudentPassword={handleUpdateStudentPassword}
                  />
                )}
              </>
            )}
          </main>
        </div>
      </div>

      {/* Mobile Bottom Tab Navigation (scrollable, compact height) */}
      <nav
        aria-label="Điều hướng di động"
        className="fixed inset-x-0 bottom-0 z-30 flex items-center gap-1 overflow-x-auto border-t border-slate-200 bg-white/95 px-2 py-2 backdrop-blur-sm lg:hidden dark:border-slate-800 dark:bg-[#161B22]/95"
      >
        {(activeRole === 'student' ? STUDENT_NAV : TEACHER_NAV).map((item) => {
          const Icon = item.icon;
          const active =
            activeRole === 'student' ? studentTab === item.id : teacherTab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => {
                if (activeRole === 'student') setStudentTab(item.id as StudentTab);
                else setTeacherTab(item.id as TeacherTab);
              }}
              className={`flex min-w-[68px] flex-1 flex-col items-center gap-1 rounded-xl px-2 py-1.5 text-[10px] font-bold transition ${
                active
                  ? 'bg-blue-50 text-blue-600 dark:bg-blue-950/60 dark:text-blue-400'
                  : 'text-slate-500 dark:text-slate-400'
              }`}
            >
              <Icon className="h-4 w-4" />
              <span className="whitespace-nowrap">{item.shortLabel}</span>
            </button>
          );
        })}
      </nav>
    </div>
  );
}
