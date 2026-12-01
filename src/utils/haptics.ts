import type { HapticMode, HapticPattern } from '../types/medical';

let audioCtx: AudioContext | null = null;
let currentHapticMode: HapticMode = 'full';

export function setGlobalHapticMode(mode: HapticMode): void {
  currentHapticMode = mode;
}

export function getGlobalHapticMode(): HapticMode {
  return currentHapticMode;
}

const VIBRATION_PATTERNS: Record<HapticPattern, number | number[]> = {
  tap: 14,
  confirm: [18, 30, 28],
  scan: [20, 40, 20, 40, 45],
  gesture: [12, 24, 16],
  sync: [15, 25, 35],
  alert: [50, 40, 50, 40, 80],
};

function getAudioContext(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  if (!audioCtx) {
    const AudioContextCtor =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (AudioContextCtor) {
      audioCtx = new AudioContextCtor();
    }
  }
  if (audioCtx && audioCtx.state === 'suspended') {
    audioCtx.resume().catch(() => {});
  }
  return audioCtx;
}

function playTactileTone(pattern: HapticPattern): void {
  const ctx = getAudioContext();
  if (!ctx) return;

  const now = ctx.currentTime;

  const schedulePulse = (startOffset: number, freq: number, duration: number, gainPeak: number) => {
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = pattern === 'alert' ? 'triangle' : 'sine';
    osc.frequency.setValueAtTime(freq, now + startOffset);
    osc.frequency.exponentialRampToValueAtTime(Math.max(55, freq * 0.62), now + startOffset + duration);

    gain.gain.setValueAtTime(0.0001, now + startOffset);
    gain.gain.linearRampToValueAtTime(gainPeak, now + startOffset + 0.006);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + startOffset + duration);

    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now + startOffset);
    osc.stop(now + startOffset + duration + 0.01);
  };

  switch (pattern) {
    case 'tap':
      schedulePulse(0, 190, 0.032, 0.06);
      break;
    case 'gesture':
      schedulePulse(0, 260, 0.038, 0.055);
      schedulePulse(0.045, 340, 0.04, 0.045);
      break;
    case 'confirm':
      schedulePulse(0, 240, 0.04, 0.06);
      schedulePulse(0.05, 360, 0.06, 0.065);
      break;
    case 'sync':
      schedulePulse(0, 320, 0.035, 0.05);
      schedulePulse(0.045, 480, 0.055, 0.055);
      break;
    case 'scan':
      schedulePulse(0, 220, 0.045, 0.055);
      schedulePulse(0.06, 330, 0.045, 0.055);
      schedulePulse(0.12, 440, 0.07, 0.06);
      break;
    case 'alert':
      schedulePulse(0, 280, 0.06, 0.08);
      schedulePulse(0.09, 210, 0.09, 0.08);
      break;
  }
}

export function triggerHaptic(pattern: HapticPattern = 'tap'): void {
  if (typeof window === 'undefined' || currentHapticMode === 'silent') {
    return;
  }

  try {
    if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
      navigator.vibrate(VIBRATION_PATTERNS[pattern]);
    }
  } catch {
    // Ignore vibration errors in restricted browser frames
  }

  if (currentHapticMode === 'full') {
    try {
      playTactileTone(pattern);
    } catch {
      // Ignore Web Audio errors before gesture unlock
    }
  }
}
