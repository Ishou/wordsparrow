// What the device remembers between visits, so a sync only moves what changed (ADR-0126 §4).

export interface SyncState {
  readonly userId: string;
  // Position in the account's change list; missing until a first full read is done.
  readonly cursor?: string;
  // Server time of the latest grids exchanged, sent back as the base of the next upload.
  readonly bases: Readonly<Record<string, string>>;
  // Grids changed here that the account does not hold yet.
  readonly toUpload: ReadonlyArray<string>;
}

export interface SyncStateStore {
  load(sessionId: string): SyncState | null;
  save(sessionId: string, state: SyncState): void;
}
