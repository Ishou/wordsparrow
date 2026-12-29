// The player's choice about motion, which wins over what the device asks for; adapter in @/infrastructure/session (ADR-0129 « Motion »).

export interface ReducedMotionStore {
  /** Keep the choice and apply it at once: less motion, or all of it. Until the first call, the device decides. */
  set(reduced: boolean): void;
}
