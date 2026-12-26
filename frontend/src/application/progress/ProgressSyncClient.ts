// Application-layer port for the identity progress-sync endpoints (ADR-0075 §3, ADR-0126 §4).

export interface RemoteProgressEntry {
  readonly puzzleId: string;
  readonly payload: { readonly [key: string]: unknown };
  readonly updatedAt: string;
}

export interface ProgressChanges {
  readonly items: ReadonlyArray<RemoteProgressEntry>;
  // Where the next call resumes; missing from servers that only know the full list.
  readonly nextCursor?: string;
  readonly hasMore: boolean;
}

export type PushResult =
  | { readonly kind: 'ok'; readonly updatedAt: string }
  // 409: the push was built on a stale read; `current` is what the account holds.
  | { readonly kind: 'conflict'; readonly current?: RemoteProgressEntry }
  // The server will never accept this grid as it is (too large, account full).
  | { readonly kind: 'refused' };

export interface ProgressSyncClient {
  // Entries written since the cursor, oldest first; everything without one. Null when the server no longer accepts the cursor.
  changes(cursor?: string): Promise<ProgressChanges | null>;
  push(
    puzzleId: string,
    payload: { readonly [key: string]: unknown },
    baseUpdatedAt?: string,
    // `keepalive` lets the request outlive an unload so a pagehide flush actually reaches the server (ADR-0075).
    opts?: { readonly keepalive?: boolean },
  ): Promise<PushResult>;
}
