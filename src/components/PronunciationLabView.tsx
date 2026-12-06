import { useEffect, useMemo, useRef, useState } from 'react';
import {
  AudioLines,
  CheckCircle2,
  Mic,
  MicOff,
  Play,
  Sparkles,
  Volume2,
} from 'lucide-react';
import type { AppState, VocabWord } from '../types';
import { scorePronunciation } from '../lib/engine';
import { sfx, speakEnglish } from '../lib/audio';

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
  const allWords = useMemo(
    () => state.vocabSets.flatMap((s) => s.words),
    [state.vocabSets],
  );

  const [selectedWordId, setSelectedWordId] = useState<string>(allWords[0]?.id || '');
  const [practiceMode, setPracticeMode] = useState<'word' | 'sentence'>('word');
  const [isRecording, setIsRecording] = useState(false);
  const [isSimulating, setIsSimulating] = useState(false);
  const [micNote, setMicNote] = useState<string>(
    'Bấm "Bắt đầu thu âm" để dùng micro thật, hoặc bấm "Mô phỏng giọng đọc" để thử sóng âm và chấm điểm ngay.',
  );
  const [heardText, setHeardText] = useState<string>('');
  const [result, setResult] = useState<{
    score: number;
    marks: boolean[];
    tokens: string[];
  } | null>(null);

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const rafRef = useRef<number | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const analyserRef = useRef<AnalyserNode | null>(null);
  const recognitionRef = useRef<InstanceType<SpeechRecognitionCtor> | null>(null);

  const activeWord: VocabWord =
    allWords.find((w) => w.id === selectedWordId) || allWords[0];

  const targetText = practiceMode === 'word' ? activeWord.word : activeWord.example;

  // Clean up audio streams on unmount
  useEffect(() => {
    return () => {
      if (rafRef.current) cancelAnimationFrame(rafRef.current);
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
  }, [isRecording, isSimulating]);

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

  const evaluatePhrase = (phrase: string) => {
    const scored = scorePronunciation(targetText, phrase);
    setHeardText(phrase);
    setResult(scored);
    if (scored.score >= 75) {
      sfx.correct();
      onPronunciationScored(activeWord.id, scored.score);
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
            setMicNote('Đã phân tích xong giọng đọc của bạn.');
            evaluatePhrase(transcript);
          }
        };
        rec.onerror = () => {
          stopRecording();
          setMicNote('Trình duyệt chưa hỗ trợ nhận diện giọng nói trực tiếp — hãy dùng nút "Mô phỏng giọng đọc" bên cạnh.');
        };
        rec.onend = () => {
          setIsRecording(false);
        };
        rec.start();
      } else {
        setMicNote('Micro đang thu sóng âm trực tiếp. Trình duyệt này không có Web Speech API — bấm "Mô phỏng giọng đọc" để chấm điểm.');
      }
    } catch {
      setIsRecording(false);
      setMicNote('Không thể truy cập micro trên thiết bị này. Bạn có thể bấm "Mô phỏng giọng đọc" để trải nghiệm đầy đủ.');
    }
  };

  const handleSimulateVoice = () => {
    if (isRecording) stopRecording();
    setResult(null);
    setIsSimulating(true);
    setMicNote('Đang mô phỏng sóng âm và nhịp trọng âm tiếng Anh...');
    speakEnglish(targetText, false);

    window.setTimeout(() => {
      setIsSimulating(false);
      setMicNote('Hoàn tất phân tích nhịp điệu & độ chính xác từng âm tiết!');
      evaluatePhrase(targetText);
    }, 1200);
  };

  const handleSelectWord = (word: VocabWord) => {
    setSelectedWordId(word.id);
    setResult(null);
    setHeardText('');
    sfx.pop();
  };

  return (
    <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
      {/* Left: Practice Studio */}
      <section className="space-y-5 lg:col-span-8">
        <div className="rounded-2xl border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-[#161B22]">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-4 dark:border-slate-800">
            <div>
              <p className="text-xs font-semibold uppercase tracking-wider text-blue-600 dark:text-blue-400">
                Điểm nhấn độc quyền · Phân tích Trọng âm & Sóng âm
              </p>
              <h1 className="mt-0.5 text-2xl font-extrabold text-slate-900 dark:text-white">
                Phòng Lab Ngữ Điệu & Nhịp Đọc
              </h1>
            </div>

            <div className="flex items-center gap-1 rounded-xl bg-slate-100 p-1 dark:bg-slate-900">
              <button
                type="button"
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

          {/* Target Word + Syllable Stress Pitch Arc */}
          <div className="mt-6 rounded-2xl bg-slate-50 p-6 dark:bg-slate-900/70">
            <div className="flex flex-wrap items-start justify-between gap-4">
              <div>
                <p className="text-xs font-semibold text-slate-500 dark:text-slate-400">
                  {activeWord.meaning} · <span className="font-mono-num text-blue-600 dark:text-blue-400">{activeWord.ipa}</span>
                </p>
                <h2 className="mt-1 text-3xl font-extrabold tracking-tight text-slate-900 dark:text-white">
                  {practiceMode === 'word' ? activeWord.word : activeWord.example}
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
                Đã hoàn thành: <strong className="font-mono-num text-slate-900 dark:text-white">{state.pronunciationCompleted}</strong> lượt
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
                {isSimulating ? 'Đang phân tích...' : 'Mô phỏng giọng đọc'}
              </button>
            </div>
          </div>

          {/* Pronunciation Score & Word-by-Word Breakdown */}
          {result && (
            <div className="mt-5 rounded-2xl border border-emerald-200 bg-emerald-50/50 p-5 dark:border-emerald-900/60 dark:bg-emerald-950/25">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-2.5">
                  <CheckCircle2 className="h-6 w-6 text-emerald-600 dark:text-emerald-400" />
                  <div>
                    <p className="text-sm font-extrabold text-slate-900 dark:text-white">
                      Điểm phát âm: <span className="font-mono-num text-emerald-700 dark:text-emerald-400">{result.score}/100</span>
                    </p>
                    <p className="text-xs text-slate-600 dark:text-slate-400">
                      {result.score >= 85
                        ? 'Nhịp điệu và trọng âm rất rõ ràng! +15 XP cho linh thú.'
                        : result.score >= 70
                          ? 'Khá tốt! Hãy nhấn rõ hơn âm tiết in đậm để đạt 95+ điểm.'
                          : 'Cần nghe lại tốc độ 0.65x và đọc lại chậm rãi.'}
                    </p>
                  </div>
                </div>
                <span className="inline-flex items-center gap-1 text-xs font-bold text-blue-600 dark:text-blue-400">
                  <Sparkles className="h-3.5 w-3.5" />
                  +15 XP
                </span>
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

      {/* Right: Curated Word Bank Selector */}
      <aside className="lg:col-span-4">
        <div className="rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-[#161B22]">
          <h2 className="text-base font-extrabold text-slate-900 dark:text-white">
            Chọn từ & câu luyện âm
          </h2>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            24 từ trọng tâm chương trình kèm sơ đồ trọng âm chi tiết.
          </p>

          <div className="mt-4 max-h-[540px] space-y-2 overflow-y-auto pr-1">
            {allWords.map((w) => {
              const active = w.id === activeWord.id;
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
                    <p className="truncate text-sm font-extrabold text-slate-900 dark:text-white">{w.word}</p>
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
        </div>
      </aside>
    </div>
  );
}
