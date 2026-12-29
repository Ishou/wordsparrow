// Vibration port and its preference; adapter in @/infrastructure/session, consumed via router context (ADR-0002 §7).

export const VIBRATION_CHOICES = ['none', 'wins', 'keys'] as const;
/** What vibrates: nothing, a found word and a finished grid, or each key as well. */
export type VibrationChoice = (typeof VIBRATION_CHOICES)[number];

/** A key pressed, a word found, two words from one letter, a finished grid. */
export type VibrationCue = 'key' | 'word' | 'words' | 'grid';

export interface Vibration {
  /** Current persisted preference (default `'wins'`). */
  load(): VibrationChoice;
  /** Persist the preference. */
  set(choice: VibrationChoice): void;
  /** Vibrate, unless the preference leaves this cue out. */
  buzz(cue: VibrationCue): void;
}
