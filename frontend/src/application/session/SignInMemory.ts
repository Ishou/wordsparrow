// Who was signed in here last, so that a page draws the right layout before the server answers. Never a proof of identity.
export interface SignInMemory {
  /** The display name; `null` for a guest, `undefined` when this browser has never known. */
  load(): string | null | undefined;
  /** `player`: their account, so that what is kept of anybody else can go. */
  remember(displayName: string | null, player?: string): void;
}
