// Synthesized sound effects via Web Audio API + native English SpeechSynthesis

let audioCtx: AudioContext | null = null;
let soundEnabled = true;

export function isSoundEnabled(): boolean {
  return soundEnabled;
}

export function setSoundEnabled(next: boolean): void {
  soundEnabled = next;
}

function playTones(freqs: number[], durationSec = 0.16, type: OscillatorType = 'triangle'): void {
  if (!soundEnabled || typeof window === 'undefined') return;
  try {
    const AudioCtor =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtor) return;
    audioCtx = audioCtx || new AudioCtor();
    if (audioCtx.state === 'suspended') {
      void audioCtx.resume();
    }
    const now = audioCtx.currentTime;
    freqs.forEach((f, idx) => {
      if (!audioCtx) return;
      const osc = audioCtx.createOscillator();
      const gain = audioCtx.createGain();
      const start = now + idx * 0.08;
      osc.type = type;
      osc.frequency.value = f;
      gain.gain.setValueAtTime(0.0001, start);
      gain.gain.exponentialRampToValueAtTime(0.14, start + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, start + durationSec);
      osc.connect(gain);
      gain.connect(audioCtx.destination);
      osc.start(start);
      osc.stop(start + durationSec + 0.04);
    });
  } catch {
    // Ignore audio context restrictions
  }
}

export const sfx = {
  correct: () => playTones([587.33, 880], 0.18),
  wrong: () => playTones([240, 195], 0.22, 'sawtooth'),
  pop: () => playTones([660], 0.09),
  complete: () => playTones([523.25, 659.25, 783.99, 1046.5], 0.26),
  hatch: () => playTones([440, 554.37, 659.25, 880, 1174.66], 0.28),
  arrow: () => playTones([920, 640], 0.07, 'triangle'),
  frost: () => playTones([1046.5, 1318.5], 0.09, 'sine'),
  cannon: () => playTones([150, 95], 0.16, 'sawtooth'),
  build: () => playTones([440, 554.37, 659.25], 0.14, 'triangle'),
  enemyKo: () => playTones([392, 523.25], 0.09, 'sine'),
  citadelHit: () => playTones([180, 125], 0.24, 'sawtooth'),
  waveClear: () => playTones([523.25, 659.25, 783.99], 0.2, 'triangle'),
  bombTick: () => playTones([1040], 0.055, 'square'),
  wireDefuse: () => playTones([659.25, 880, 1174.66], 0.16, 'triangle'),
  bombPenalty: () => playTones([260, 155, 110], 0.22, 'sawtooth'),
  bombExplode: () => playTones([140, 92, 62], 0.34, 'sawtooth'),
};

export function speakEnglish(text: string, slow = false): boolean {
  if (typeof window === 'undefined' || !('speechSynthesis' in window) || !text) return false;
  try {
    window.speechSynthesis.cancel();
    const utter = new SpeechSynthesisUtterance(text);
    utter.lang = 'en-US';
    utter.rate = slow ? 0.65 : 0.94;
    const voices = window.speechSynthesis.getVoices();
    const preferred =
      voices.find((v) => /en[-_]US/i.test(v.lang) && /Google|Natural|Aria|Jenny|Samantha/i.test(v.name)) ||
      voices.find((v) => /en[-_]US/i.test(v.lang)) ||
      voices.find((v) => /^en/i.test(v.lang));
    if (preferred) utter.voice = preferred;
    window.speechSynthesis.speak(utter);
    return true;
  } catch {
    return false;
  }
}
