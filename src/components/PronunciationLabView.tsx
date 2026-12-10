import { useEffect, useMemo, useRef, useState } from 'react';
import {
  AudioLines,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  FolderOpen,
  Mic,
  MicOff,
  Play,
  Search,
  Sparkles,
  Volume2,
} from 'lucide-react';
import type { AppState, VocabWord } from '../types';
import { foldVietnamese } from '../lib/engine';
import { sfx, speakEnglish } from '../lib/audio';
import {
  buildPronunciationTopicSummaries,
  evaluatePronunciationAttempt,
  getInitialPronunciationTopicId,
  getPronunciationTopicWords,
  groupPronunciationWordsByTopic,
  resolvePronunciationTopicSelection,
  stepPronunciationWordId,
} from '../lib/pronunciationTopics';

interface PronunciationLabViewProps {
  state: AppState;
  onPronunciationScored: (wordId: string, score: number) => void;
}

type SpeechRecognitionCtor = new () => {
  lang: string;
  interimResults: boolean;
  maxAlternatives: number;
  onresult: ((e: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null;
  onerror: ((e: { error: string }) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
};

export function PronunciationLabView({
  state,
  onPronunciationScored,
}: PronunciationLabViewProps) {
  const [selectedTopicId, setSelectedTopicId] = useState<string>(() =>
    getInitialPronunciationTopicId(state.vocabSets),
  );
  const [topicQuery, setTopicQuery] = useState('');
  const [wordQuery, setWordQuery] = useState('');
  const [practicedWordIds, setPracticedWordIds] = useState<string[]>([]);

  const effectiveTopicId = useMemo(
    () => resolvePronunciationTopicSelection(state.vocabSets, selectedTopicId),
    [state.vocabSets, selectedTopicId],
  );

  const practicedSet = useMemo(() => new Set(practicedWordIds), [practicedWordIds]);

  const topicSummaries = useMemo(
    () => buildPronunciationTopicSummaries(state.vocabSets, practicedSet),
    [state.vocabSets, practicedSet],
  );

  const visibleTopicSummaries = useMemo(() => {
    const q = foldVietnamese(topicQuery);
    if (!q) return topicSummaries;
    return topicSummaries.filter((t) => foldVietnamese(t.title).includes(q));
  }, [topicSummaries, topicQuery]);

  const totalAllWords = useMemo(
    () => state.vocabSets.reduce((sum, s) => sum + s.words.length, 0),
    [state.vocabSets],
  );

  const topicWords = useMemo(
    () => getPronunciationTopicWords(state.vocabSets, effectiveTopicId),
    [state.vocabSets, effectiveTopicId],
  );

  const filteredTopicWords = useMemo(() => {
    const q = foldVietnamese(wordQuery);
    if (!q) return topicWords;
    return topicWords.filter(
      ({ word, setTitle }) =>
        foldVietnamese(word.word).includes(q) ||
        foldVietnamese(word.meaning).includes(q) ||
        foldVietnamese(setTitle).includes(q),
    );
  }, [topicWords, wordQuery]);

  const groupedSidebarWords = useMemo(
    () => groupPronunciationWordsByTopic(filteredTopicWords),
    [filteredTopicWords],
  );

  const activeTopicSummary = useMemo(
    () =>
      effectiveTopicId === 'all'
        ? null
        : topicSummaries.find((t) => t.id === effectiveTopicId) || null,
    [effectiveTopicId, topicSummaries],
  );

  const [selectedWordId, setSelectedWordId] = useState<string>(
    () => topicWords[0]?.word.id || '',
  );
  const [practiceMode, setPracticeMode] = useState<'word' | 'sentence'>('word');
  const [isRecording, setIsRecording] = useState(false);
  const [isSimulating, setIsSimulating] = useState(false);
  const [micNote, setMicNote] = useState<string>(
    'Bấm "Bắt đầu thu âm" và đọc trực tiếp qua micro để hệ thống đo lường, chấm điểm và cộng XP. Nút "Mô phỏng giọng đọc" chỉ phát mẫu tham khảo, không tính điểm.',
  );
  const [heardText, setHeardText] = useState<string>('');
  const [result, setResult] = useState<{
    score: number;
    marks: boolean[];
    tokens: string[];
    awardXp: number;
  } | null>(null);

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const rafRef = useRef<number | null>(null);
  const simTimerRef = useRef<number | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const analyserRef = useRef<AnalyserNode | null>(null);
  const recognitionRef = useRef<InstanceType<SpeechRecognitionCtor> | null>(null);

  const activeIndex = useMemo(() => {
    const idx = topicWords.findIndex((item) => item.word.id === selectedWordId);
    return idx >= 0 ? idx : 0;
  }, [topicWords, selectedWordId]);

  const activeItem = topicWords[activeIndex];
  const activeWord: VocabWord | undefined = activeItem?.word;

  const targetText = activeWord
    ? practiceMode === 'word'
      ? activeWord.word
      : activeWord.example.trim() || activeWord.word
    : '';

  // Clean up audio streams and timers on unmount
  useEffect(() => {
    return () => {
      if (rafRef.current) cancelAnimationFrame(rafRef.current);
      if (simTimerRef.current) window.clearTimeout(simTimerRef.current);
      streamRef.current?.getTracks().forEach((t) => t.stop());
      audioCtxRef.current?.close().catch(() => {});
      try {
        recognitionRef.current?.stop();
      } catch {
        // ignore
      }
    };
  }, []);

  // Draw idle or live waveform on Canvas
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let phase = 0;
    const dataArray = new Uint8Array(64);

    const draw = () => {
      const w = canvas.width;
      const h = canvas.height;
      ctx.clearRect(0, 0, w, h);

      const barCount = 44;
      const gap = 4;
      const barW = (w - gap * (barCount - 1)) / barCount;

      if (isRecording && analyserRef.current) {
        analyserRef.current.getByteFrequencyData(dataArray);
      }

      for (let i = 0; i < barCount; i++) {
        let energy = 0.12;
        if (isRecording && analyserRef.current) {
          const val = dataArray[i % dataArray.length] / 255;
          energy = Math.max(0.14, val);
        } else if (isSimulating) {
          // Expressive syllable-like energy envelope
          const env = Math.sin((i / barCount) * Math.PI);
          energy = 0.18 + Math.abs(Math.sin(phase + i * 0.42)) * 0.78 * env;
        } else {
          energy = 0.12 + Math.abs(Math.sin(phase * 0.35 + i * 0.3)) * 0.14;
        }

        const barH = Math.max(6, energy * (h - 14));
        const x = i * (barW + gap);
        const y = (h - barH) / 2;

        ctx.fillStyle = isRecording
          ? '#DC2626'
          : isSimulating
            ? '#2563EB'
            : '#94A3B8';
        ctx.beginPath();
        ctx.roundRect(x, y, barW, barH, 4);
        ctx.fill();
      }

      phase += isSimulating ? 0.18 : 0.04;
      rafRef.current = requestAnimationFrame(draw);
    };

    rafRef.current = requestAnimationFrame(draw);
    return () => {
      if (rafRef.current) cancelAnimationFrame(rafRef.current);
    };
  }, [isRecording, isSimulating, activeWord?.id]);

  const stopRecording = () => {
    setIsRecording(false);
    streamRef.current?.getTracks().forEach((t) => t.stop());
    streamRef.current = null;
    analyserRef.current = null;
    try {
      recognitionRef.current?.stop();
    } catch {
      // ignore
    }
  };

  const handleSelectTopic = (topicId: string) => {
    if (isRecording) stopRecording();
    setSelectedTopicId(topicId);
    setWordQuery('');
    const nextWords = getPronunciationTopicWords(state.vocabSets, topicId);
    setSelectedWordId(nextWords[0]?.word.id || '');
    setResult(null);
    setHeardText('');
    sfx.pop();
  };

  const evaluateRecordedPhrase = (phrase: string) => {
    if (!activeWord) return;
    const outcome = evaluatePronunciationAttempt(targetText, phrase, 'recording');
    if (!outcome.shouldScore || !outcome.result) return;
    setHeardText(phrase);
    setResult({ ...outcome.result, awardXp: outcome.awardXp });
    if (outcome.passed) {
      sfx.correct();
      setPracticedWordIds((prev) =>
        prev.includes(activeWord.id) ? prev : [...prev, activeWord.id],
      );
      onPronunciationScored(activeWord.id, outcome.result.score);
    } else {
      sfx.wrong();
    }
  };

  const handleToggleMic = async () => {
    if (isRecording) {
      stopRecording();
      return;
    }

    setResult(null);
    setHeardText('');
    setMicNote('Đang mở micro và lắng nghe giọng đọc tiếng Anh...');

    try {
      if (navigator.mediaDevices?.getUserMedia) {
        const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
        streamRef.current = stream;
        try {
          const AudioCtor =
            window.AudioContext ||
            (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
          if (AudioCtor) {
            const ctx = new AudioCtor();
            audioCtxRef.current = ctx;
            const src = ctx.createMediaStreamSource(stream);
            const analyser = ctx.createAnalyser();
            analyser.fftSize = 128;
            src.connect(analyser);
            analyserRef.current = analyser;
          }
        } catch {
          // Waveform analyser unavailable; continue with speech recognition
        }
      }

      const SpeechRec =
        (window as unknown as { SpeechRecognition?: SpeechRecognitionCtor; webkitSpeechRecognition?: SpeechRecognitionCtor })
          .SpeechRecognition ||
        (window as unknown as { webkitSpeechRecognition?: SpeechRecognitionCtor }).webkitSpeechRecognition;

      setIsRecording(true);

      if (SpeechRec) {
        const rec = new SpeechRec();
        recognitionRef.current = rec;
        rec.lang = 'en-US';
        rec.interimResults = false;
        rec.maxAlternatives = 1;
        rec.onresult = (e) => {
          const transcript = e.results[0]?.[0]?.transcript || '';
          stopRecording();
          if (transcript) {
            setMicNote('Đã đo lường và chấm điểm xong giọng đọc thu âm của bạn.');
            evaluateRecordedPhrase(transcript);
          }
        };
        rec.onerror = () => {
          stopRecording();
          setMicNote('Không nhận diện được giọng đọc từ micro. Hãy kiểm tra micro và bấm "Bắt đầu thu âm" để đọc lại (chỉ thu âm trực tiếp mới được chấm điểm & cộng XP).');
        };
        rec.onend = () => {
          setIsRecording(false);
        };
        rec.start();
      } else {
        setMicNote('Micro đang thu sóng âm trực tiếp, nhưng trình duyệt này chưa hỗ trợ nhận diện giọng nói để chấm điểm tự động. Hãy dùng Chrome/Edge và bấm "Bắt đầu thu âm".');
      }
    } catch {
      setIsRecording(false);
      setMicNote('Không thể truy cập micro trên thiết bị này. Hãy cấp quyền micro và bấm "Bắt đầu thu âm" để đo lường & cộng XP (Mô phỏng giọng đọc chỉ phát mẫu, không tính điểm).');
    }
  };

  const handleSimulateVoice = () => {
    if (!targetText) return;
    if (isRecording) stopRecording();
    if (simTimerRef.current) window.clearTimeout(simTimerRef.current);
    setResult(null);
    setHeardText('');
    setIsSimulating(true);
    setMicNote('Đang phát giọng đọc mẫu & mô phỏng sóng âm tham khảo (không tính điểm, không cộng XP)...');
    speakEnglish(targetText, false);

    simTimerRef.current = window.setTimeout(() => {
      simTimerRef.current = null;
      setIsSimulating(false);
      setMicNote('Đã phát xong giọng đọc mẫu tham khảo (không cộng XP). Hãy bấm "Bắt đầu thu âm" và tự đọc qua micro để được đo lường và tính điểm.');
    }, 1200);
  };

  const handleSelectWord = (word: VocabWord) => {
    if (isRecording) stopRecording();
    setSelectedWordId(word.id);
    setResult(null);
    setHeardText('');
    sfx.pop();
  };

  const handleStepWord = (delta: -1 | 1) => {
    if (topicWords.length <= 1 || !activeWord) return;
    if (isRecording) stopRecording();
    const nextId = stepPronunciationWordId(topicWords, activeWord.id, delta);
    if (nextId) {
      setSelectedWordId(nextId);
      setResult(null);
      setHeardText('');
      sfx.pop();
    }
  };

  const nonEmptyTopics = topicSummaries.filter((t) => t.totalWords > 0);

  return (
    <div className="space-y-6">
      {/* Top Header & Teacher-Created Topic Chooser */}
      <section className="rounded-2xl border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-[#161B22]">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <p className="text-xs font-semibold uppercase tracking-wider text-blue-600 dark:text-blue-400">
              Luyện phát âm theo chủ đề giáo viên tạo · Phân tích Trọng âm & Sóng âm
            </p>
            <h1 className="mt-1 text-2xl font-extrabold text-slate-900 dark:text-white">
              Phòng Lab Ngữ Điệu & Nhịp Đọc
            </h1>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <div className="flex items-center gap-1 rounded-xl bg-slate-100 p-1 dark:bg-slate-900">
              <button
                type="button"
                aria-pressed={practiceMode === 'word'}
                onClick={() => {
                  setPracticeMode('word');
                  setResult(null);
                }}
                className={`rounded-lg px-3 py-1.5 text-xs font-bold transition ${
                  practiceMode === 'word'
                    ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-800 dark:text-white'
                    : 'text-slate-600 dark:text-slate-400'
                }`}
              >
                Luyện từ đơn
              </button>
              <button
                type="button"
                aria-pressed={practiceMode === 'sentence'}
                onClick={() => {
                  setPracticeMode('sentence');
                  setResult(null);
                }}
                className={`rounded-lg px-3 py-1.5 text-xs font-bold transition ${
                  practiceMode === 'sentence'
                    ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-800 dark:text-white'
                    : 'text-slate-600 dark:text-slate-400'
                }`}
              >
                Luyện cả câu
              </button>
            </div>
          </div>
        </div>

        {/* Teacher-Created Topic Selector Bar */}
        <div
          aria-label="Chọn chủ đề muốn luyện phát âm"
          className="mt-5 rounded-xl border border-slate-200/80 bg-slate-50/70 p-4 dark:border-slate-800 dark:bg-slate-900/40"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="flex items-center gap-1.5 text-xs font-extrabold uppercase tracking-wider text-slate-700 dark:text-slate-200">
              <FolderOpen className="h-3.5 w-3.5 text-blue-600 dark:text-blue-400" />
              Chọn chủ đề muốn luyện ({state.vocabSets.length} chủ đề giáo viên tạo)
            </p>
            {state.vocabSets.length > 6 && (
              <div className="relative w-full sm:w-56">
                <Search className="pointer-events-none absolute top-1/2 left-2.5 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
                <input
                  type="search"
                  aria-label="Tìm nhanh chủ đề luyện phát âm"
                  value={topicQuery}
                  onChange={(e) => setTopicQuery(e.target.value)}
                  placeholder="Tìm chủ đề..."
                  className="w-full rounded-lg border border-slate-200 bg-white py-1.5 pr-2.5 pl-8 text-xs text-slate-900 focus:border-blue-500 focus:outline-hidden dark:border-slate-700 dark:bg-slate-900 dark:text-white"
                />
              </div>
            )}
          </div>

          {state.vocabSets.length === 0 ? (
            <p className="mt-2.5 text-xs text-slate-500 dark:text-slate-400">
              Giáo viên chưa tạo chủ đề từ vựng nào. Khi giáo viên thêm chủ đề ở mục Quản trị từ vựng, danh sách sẽ hiển thị tại đây.
            </p>
          ) : (
            <div className="mt-3 flex flex-wrap gap-2">
              {visibleTopicSummaries.map((topic) => {
                const active = effectiveTopicId === topic.id;
                return (
                  <button
                    key={topic.id}
                    type="button"
                    aria-pressed={active}
                    onClick={() => handleSelectTopic(topic.id)}
                    className={`inline-flex items-center gap-1.5 rounded-xl border px-3.5 py-2 text-xs font-bold transition ${
                      active
                        ? 'border-blue-600 bg-blue-600 text-white shadow-xs'
                        : 'border-slate-200 bg-white text-slate-700 hover:border-blue-300 hover:bg-blue-50/50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300 dark:hover:bg-slate-800'
                    }`}
                  >
                    <span>{topic.title}</span>
                    <span
                      className={`font-mono-num ${
                        active ? 'text-blue-100' : 'text-slate-500 dark:text-slate-400'
                      }`}
                    >
                      ({topic.practicedCount > 0 ? `${topic.practicedCount}/${topic.totalWords}` : `${topic.totalWords} từ`})
                    </span>
                  </button>
                );
              })}

              {state.vocabSets.length > 1 && !topicQuery.trim() && (
                <button
                  type="button"
                  aria-pressed={effectiveTopicId === 'all'}
                  onClick={() => handleSelectTopic('all')}
                  className={`inline-flex items-center gap-1.5 rounded-xl border px-3.5 py-2 text-xs font-bold transition ${
                    effectiveTopicId === 'all'
                      ? 'border-slate-900 bg-slate-900 text-white dark:border-slate-100 dark:bg-slate-100 dark:text-slate-900'
                      : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-400'
                  }`}
                >
                  <span>Tất cả chủ đề</span>
                  <span className="font-mono-num opacity-80">({totalAllWords} từ)</span>
                </button>
              )}

              {visibleTopicSummaries.length === 0 && topicQuery.trim() && (
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Không tìm thấy chủ đề khớp với “{topicQuery.trim()}”.
                </p>
              )}
            </div>
          )}
        </div>
      </section>

      {/* Empty State for Selected Topic */}
      {!activeWord || !activeItem ? (
        <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-10 text-center dark:border-slate-700 dark:bg-[#161B22]">
          <p className="text-sm font-bold text-slate-800 dark:text-slate-200">
            {activeTopicSummary
              ? `Chủ đề “${activeTopicSummary.title}” hiện chưa có từ vựng nào để luyện phát âm.`
              : 'Chưa có từ vựng nào để luyện phát âm.'}
          </p>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            Hãy chọn một chủ đề khác ở thanh phía trên hoặc nhờ giáo viên bổ sung thêm từ vựng vào chủ đề này.
          </p>
          {nonEmptyTopics.length > 0 && (
            <div className="mt-4 flex flex-wrap justify-center gap-2">
              {nonEmptyTopics.map((t) => (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => handleSelectTopic(t.id)}
                  className="rounded-xl border border-blue-200 bg-blue-50/70 px-3.5 py-2 text-xs font-bold text-blue-700 transition hover:bg-blue-100 dark:border-blue-900 dark:bg-blue-950/40 dark:text-blue-300"
                >
                  Chuyển sang {t.title} ({t.totalWords} từ)
                </button>
              ))}
            </div>
          )}
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
          {/* Left: Practice Studio */}
          <section className="space-y-5 lg:col-span-8">
            <div className="rounded-2xl border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-[#161B22]">
              {/* Active Topic Context Strip */}
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-4 text-xs dark:border-slate-800">
                <div className="flex flex-wrap items-center gap-2 font-semibold text-slate-500 dark:text-slate-400">
                  <span className="font-extrabold text-blue-600 dark:text-blue-400">
                    Chủ đề: {activeItem.setTitle}
                  </span>
                  <span>·</span>
                  <span className="font-mono-num">
                    Từ {activeIndex + 1}/{topicWords.length}
                  </span>
                  {practicedSet.has(activeWord.id) && (
                    <>
                      <span>·</span>
                      <span className="inline-flex items-center gap-1 font-bold text-emerald-600 dark:text-emerald-400">
                        <CheckCircle2 className="h-3.5 w-3.5" />
                        Đã luyện đạt
                      </span>
                    </>
                  )}
                </div>

                {topicWords.length > 1 && (
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => handleStepWord(-1)}
                      className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1 text-xs font-bold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
                    >
                      <ChevronLeft className="h-3.5 w-3.5" />
                      Từ trước
                    </button>
                    <button
                      type="button"
                      onClick={() => handleStepWord(1)}
                      className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1 text-xs font-bold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
                    >
                      Từ tiếp theo
                      <ChevronRight className="h-3.5 w-3.5" />
                    </button>
                  </div>
                )}
              </div>

              {/* Target Word + Syllable Stress Pitch Arc */}
              <div className="mt-5 rounded-2xl bg-slate-50 p-6 dark:bg-slate-900/70">
                <div className="flex flex-wrap items-start justify-between gap-4">
                  <div className="min-w-0 flex-1">
                    <p className="text-xs font-semibold text-slate-500 dark:text-slate-400">
                      {activeWord.meaning} ·{' '}
                      <span className="font-mono-num text-blue-600 dark:text-blue-400">
                        {activeWord.ipa}
                      </span>
                    </p>
                    <h2 className="mt-1 break-words text-3xl font-extrabold tracking-tight text-slate-900 dark:text-white">
                      {targetText}
                    </h2>
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => speakEnglish(targetText, false)}
                      className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-bold text-slate-800 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                    >
                      <Volume2 className="h-4 w-4 text-blue-600 dark:text-blue-400" />
                      Nghe chuẩn
                    </button>
                    <button
                      type="button"
                      onClick={() => speakEnglish(targetText, true)}
                      className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-bold text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
                    >
                      Chậm 0.65x
                    </button>
                  </div>
                </div>

                {/* Visual Syllable Stress Map */}
                <div className="mt-6 border-t border-slate-200/80 pt-5 dark:border-slate-800">
                  <div className="flex items-center justify-between text-xs font-semibold text-slate-500 dark:text-slate-400">
                    <span>Bản đồ trọng âm (âm tiết nhấn mạnh nâng cao độ)</span>
                    <span className="font-mono-num">{activeWord.syllables.length} âm tiết</span>
                  </div>

                  {/* Intonation Pitch Contour Curve */}
                  <svg
                    viewBox={`0 0 ${Math.max(160, activeWord.syllables.length * 76)} 34`}
                    className="mx-auto mt-3 h-8 w-full max-w-md overflow-visible"
                    aria-hidden="true"
                  >
                    <polyline
                      fill="none"
                      className="stroke-blue-500/70 dark:stroke-blue-400/70"
                      strokeWidth="2.5"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      points={activeWord.syllables
                        .map((s, i) => `${i * 76 + 38},${s.stressed ? 8 : 26}`)
                        .join(' ')}
                    />
                    {activeWord.syllables.map((s, i) => (
                      <circle
                        key={i}
                        cx={i * 76 + 38}
                        cy={s.stressed ? 8 : 26}
                        r={s.stressed ? 5 : 3.5}
                        className={
                          s.stressed
                            ? 'fill-blue-600 dark:fill-blue-400'
                            : 'fill-slate-300 dark:fill-slate-600'
                        }
                      />
                    ))}
                  </svg>

                  <div className="mt-2 flex flex-wrap items-end justify-center gap-3">
                    {activeWord.syllables.map((syl, idx) => (
                      <div key={idx} className="flex flex-col items-center gap-1.5">
                        <div
                          className={`flex items-center justify-center rounded-xl px-4 font-mono-num font-extrabold transition ${
                            syl.stressed
                              ? 'h-14 bg-blue-600 text-lg text-white shadow-md shadow-blue-600/20'
                              : 'h-10 border border-slate-200 bg-white text-sm text-slate-600 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300'
                          }`}
                        >
                          {syl.text}
                        </div>
                        <span className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                          {syl.stressed ? 'Nhấn mạnh' : 'Lướt nhẹ'}
                        </span>
                      </div>
                    ))}
                  </div>

                  {activeWord.tip && (
                    <p className="mt-4 text-center text-xs font-medium text-blue-700 dark:text-blue-300">
                      Mẹo ngữ điệu: {activeWord.tip}
                    </p>
                  )}
                </div>
              </div>

              {/* Live Audio Waveform Canvas */}
              <div className="mt-5 rounded-2xl border border-slate-200 p-5 dark:border-slate-800">
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs font-semibold text-slate-500 dark:text-slate-400">
                  <span className="inline-flex items-center gap-1.5">
                    <AudioLines className="h-4 w-4 text-blue-600 dark:text-blue-400" />
                    Phổ năng lượng giọng nói thời gian thực
                  </span>
                  <span>
                    Đã hoàn thành:{' '}
                    <strong className="font-mono-num text-slate-900 dark:text-white">
                      {state.pronunciationCompleted}
                    </strong>{' '}
                    lượt
                  </span>
                </div>

                <div className="mt-3 overflow-hidden rounded-xl bg-slate-50 p-3 dark:bg-slate-950/70">
                  <canvas
                    ref={canvasRef}
                    width={640}
                    height={96}
                    className="h-24 w-full"
                    aria-label="Biểu đồ sóng âm phát âm"
                  />
                </div>

                <p className="mt-3 text-xs text-slate-600 dark:text-slate-400">{micNote}</p>

                <div className="mt-4 flex flex-wrap items-center gap-3">
                  <button
                    type="button"
                    onClick={handleToggleMic}
                    className={`inline-flex items-center gap-2 rounded-xl px-5 py-2.5 text-sm font-bold text-white transition ${
                      isRecording
                        ? 'bg-rose-600 hover:bg-rose-700'
                        : 'bg-blue-600 hover:bg-blue-700'
                    }`}
                  >
                    {isRecording ? <MicOff className="h-4 w-4" /> : <Mic className="h-4 w-4" />}
                    {isRecording ? 'Dừng thu âm' : 'Bắt đầu thu âm'}
                  </button>

                  <button
                    type="button"
                    disabled={isSimulating}
                    onClick={handleSimulateVoice}
                    className="inline-flex items-center gap-2 rounded-xl border border-slate-200 bg-slate-50 px-4 py-2.5 text-sm font-bold text-slate-800 transition hover:bg-slate-100 disabled:opacity-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 dark:hover:bg-slate-700"
                  >
                    <Play className="h-4 w-4 text-blue-600 dark:text-blue-400" />
                    {isSimulating ? 'Đang phát mẫu...' : 'Mô phỏng giọng đọc (Nghe mẫu)'}
                  </button>
                </div>
              </div>

              {/* Pronunciation Score & Word-by-Word Breakdown (Recording only) */}
              {result && (
                <div className="mt-5 rounded-2xl border border-emerald-200 bg-emerald-50/50 p-5 dark:border-emerald-900/60 dark:bg-emerald-950/25">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div className="flex items-center gap-2.5">
                      <CheckCircle2 className="h-6 w-6 text-emerald-600 dark:text-emerald-400" />
                      <div>
                        <p className="text-sm font-extrabold text-slate-900 dark:text-white">
                          Điểm phát âm:{' '}
                          <span className="font-mono-num text-emerald-700 dark:text-emerald-400">
                            {result.score}/100
                          </span>
                        </p>
                        <p className="text-xs text-slate-600 dark:text-slate-400">
                          {result.score >= 85
                            ? `Nhịp điệu và trọng âm rất rõ ràng! +${result.awardXp} XP cho linh thú.`
                            : result.score >= 75
                              ? `Khá tốt! Đạt +${result.awardXp} XP. Hãy nhấn rõ hơn âm tiết in đậm để đạt 85+ điểm.`
                              : 'Chưa đạt mức cộng XP (cần từ 75 điểm trở lên). Hãy nghe lại tốc độ 0.65x và bấm "Bắt đầu thu âm" để đọc lại.'}
                        </p>
                      </div>
                    </div>
                    {result.awardXp > 0 ? (
                      <span className="inline-flex items-center gap-1 text-xs font-bold text-blue-600 dark:text-blue-400">
                        <Sparkles className="h-3.5 w-3.5" />
                        +{result.awardXp} XP
                      </span>
                    ) : (
                      <span className="text-xs font-bold text-slate-500 dark:text-slate-400">
                        Chưa cộng XP
                      </span>
                    )}
                  </div>

                  <div className="mt-4 flex flex-wrap gap-2">
                    {result.tokens.map((tok, i) => (
                      <span
                        key={i}
                        className={`rounded-lg px-2.5 py-1 text-sm font-bold ${
                          result.marks[i]
                            ? 'bg-emerald-600/15 text-emerald-800 dark:bg-emerald-500/20 dark:text-emerald-300'
                            : 'bg-rose-600/15 text-rose-800 dark:bg-rose-500/20 dark:text-rose-300'
                        }`}
                      >
                        {tok}
                      </span>
                    ))}
                  </div>
                  {heardText && (
                    <p className="mt-3 text-xs text-slate-500 dark:text-slate-400">
                      Hệ thống nhận diện: “{heardText}”
                    </p>
                  )}
                </div>
              )}
            </div>
          </section>

          {/* Right: Topic-Scoped Word List */}
          <aside className="lg:col-span-4">
            <div className="rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-[#161B22]">
              <h2 className="text-base font-extrabold text-slate-900 dark:text-white">
                {activeTopicSummary
                  ? `Danh sách từ · ${activeTopicSummary.title}`
                  : 'Từ luyện âm theo từng chủ đề'}
              </h2>
              <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                {activeTopicSummary
                  ? `Đang hiển thị ${topicWords.length} từ thuộc chủ đề này.`
                  : `Đang hiển thị ${topicWords.length} từ thuộc ${state.vocabSets.length} chủ đề.`}
              </p>

              {topicWords.length > 6 && (
                <div className="relative mt-3">
                  <Search className="pointer-events-none absolute top-1/2 left-3 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
                  <input
                    type="search"
                    aria-label="Tìm từ trong chủ đề đang luyện"
                    value={wordQuery}
                    onChange={(e) => setWordQuery(e.target.value)}
                    placeholder="Tìm từ tiếng Anh hoặc nghĩa..."
                    className="w-full rounded-xl border border-slate-200 bg-slate-50 py-2 pr-3 pl-8 text-xs text-slate-900 focus:border-blue-500 focus:bg-white focus:outline-hidden dark:border-slate-700 dark:bg-slate-900 dark:text-white"
                  />
                </div>
              )}

              <div className="mt-3 max-h-[520px] space-y-3 overflow-y-auto pr-1">
                {groupedSidebarWords.length === 0 ? (
                  <p className="rounded-xl border border-dashed border-slate-200 p-4 text-center text-xs text-slate-500 dark:border-slate-700 dark:text-slate-400">
                    Không có từ nào khớp với “{wordQuery.trim()}”.
                  </p>
                ) : (
                  groupedSidebarWords.map((group) => (
                    <div key={group.setId} className="space-y-2">
                      {effectiveTopicId === 'all' && (
                        <p className="px-1 pt-1 text-[11px] font-extrabold uppercase tracking-wider text-blue-600 dark:text-blue-400">
                          {group.title} ({group.items.length})
                        </p>
                      )}
                      {group.items.map(({ word: w }) => {
                        const active = w.id === activeWord.id;
                        const practiced = practicedSet.has(w.id);
                        return (
                          <button
                            key={w.id}
                            type="button"
                            onClick={() => handleSelectWord(w)}
                            className={`flex w-full items-center justify-between rounded-xl border px-3.5 py-2.5 text-left transition ${
                              active
                                ? 'border-blue-600 bg-blue-50/70 dark:border-blue-500 dark:bg-blue-950/40'
                                : 'border-slate-200 hover:bg-slate-50 dark:border-slate-800 dark:hover:bg-slate-800/50'
                            }`}
                          >
                            <div className="min-w-0 flex-1">
                              <p className="flex items-center gap-1.5 truncate text-sm font-extrabold text-slate-900 dark:text-white">
                                <span className="truncate">{w.word}</span>
                                {practiced && (
                                  <CheckCircle2
                                    aria-label="Đã luyện đạt"
                                    className="h-3.5 w-3.5 shrink-0 text-emerald-600 dark:text-emerald-400"
                                  />
                                )}
                              </p>
                              <p className="truncate font-mono-num text-[11px] text-slate-500 dark:text-slate-400">
                                {w.ipa} · {w.meaning}
                              </p>
                            </div>
                            <span className="shrink-0 pl-3 font-mono-num text-xs font-bold text-blue-600 dark:text-blue-400">
                              {w.syllables.map((s) => (s.stressed ? '●' : '·')).join('')}
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  ))
                )}
              </div>
            </div>
          </aside>
        </div>
      )}
    </div>
  );
}

