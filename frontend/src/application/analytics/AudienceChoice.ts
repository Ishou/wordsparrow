/** Whether the player lets their visits be counted (ADR-0131 §2). */
export interface AudienceChoice {
  /** The browser already objects for the player: the choice below changes nothing. */
  readonly refusedByBrowser: boolean;
  load(): boolean;
  set(on: boolean): void;
  /** Erases what was kept to count; the choice itself stays. */
  eraseKept(): void;
}
