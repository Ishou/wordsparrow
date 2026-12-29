// The player's own wish for less motion, added to what the device asks for; adapter in @/infrastructure/session (ADR-0129 « Motion »).

export interface ReducedMotionStore {
  /** Current persisted preference (default `false`), whatever the device asks for. */
  load(): boolean;
  /** Persist the preference and apply it at once. */
  set(enabled: boolean): void;
}
