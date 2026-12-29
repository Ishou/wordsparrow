// Vibration and its preference. Storage failures degrade to the default (wins), never throw.
import { VIBRATION_CHOICES, type Vibration, type VibrationChoice, type VibrationCue } from '@/application/session/Vibration';

const KEY = 'wordsparrow.vibration';
const DEFAULT: VibrationChoice = 'wins';
const PATTERNS: Readonly<Record<VibrationCue, number | number[]>> = { key: 5, word: 14, words: [14, 50, 14], grid: [18, 70, 18, 70, 40] };

function load(): VibrationChoice {
  try {
    const stored = globalThis.localStorage?.getItem(KEY);
    return VIBRATION_CHOICES.find((choice) => choice === stored) ?? DEFAULT;
  } catch {
    return DEFAULT;
  }
}

function set(choice: VibrationChoice): void {
  try {
    globalThis.localStorage?.setItem(KEY, choice);
  } catch {
    // best-effort persistence
  }
}

/** Undefined where nothing can vibrate: iPhones have no such call, and computers ignore it. */
export function createVibration(): Vibration | undefined {
  if (typeof navigator.vibrate !== 'function' || !(navigator.maxTouchPoints > 0)) return undefined;
  const buzz = (cue: VibrationCue) => {
    const choice = load();
    if (choice === 'keys' || (choice === 'wins' && cue !== 'key')) navigator.vibrate(PATTERNS[cue]);
  };
  return { load, set, buzz };
}
