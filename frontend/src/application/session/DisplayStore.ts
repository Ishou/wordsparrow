// How the player wants the site drawn on this device; adapter in @/infrastructure/session (ADR-0129 §17).

export type DisplaySetting = 'strongContrast';

export interface DisplayStore {
  /** Keep the choice and apply it at once. Until the first call, the device decides. */
  set(setting: DisplaySetting, on: boolean): void;
}
