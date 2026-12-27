// Ambience-preference port (ADR-0129); adapter in @/infrastructure/session, consumed via router context (ADR-0002 §7).
import type { AmbienceChoice } from '@/domain/session/dayBucket';

export type ThemePreference = AmbienceChoice;

export interface ThemeStore {
  /** Current persisted preference (default `'heure'`). */
  load(): ThemePreference;
  /** Persist the preference and apply it to the document. */
  set(pref: ThemePreference): void;
}
