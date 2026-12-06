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
