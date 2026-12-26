// HTTP adapter for the ProgressSyncClient port (ADR-0075 §3).
import type {
  ProgressChanges,
  ProgressSyncClient,
  PushResult,
} from '@/application/progress/ProgressSyncClient';
import { createIdentityApiClient, type IdentityApiClient } from './client';

const PAGE_SIZE = 200;
// Malformed, account full, too large: sending the same grid again cannot succeed.
const FINAL_REFUSALS = new Set([400, 403, 413]);

export interface HttpProgressSyncClientOptions {
  readonly baseUrl: string;
  readonly fetch?: typeof globalThis.fetch;
}

export function createHttpProgressSyncClient(
  options:
    | HttpProgressSyncClientOptions
    | { readonly baseUrl: string; readonly client: IdentityApiClient },
): ProgressSyncClient {
  const client =
    'client' in options
      ? options.client
      : createIdentityApiClient({ baseUrl: options.baseUrl, fetch: options.fetch });

  return {
    async changes(cursor?: string): Promise<ProgressChanges | null> {
      const { data, error, response } = await client.GET('/v1/users/me/progress', {
        params: { query: { cursor, limit: PAGE_SIZE } },
        credentials: 'include',
      });
      if (response.status === 400 && cursor !== undefined) return null;
      if (error) {
        const detail = error.detail ?? error.title ?? `HTTP ${response.status}`;
        throw new Error(`progress changes failed: ${detail}`);
      }
      return { items: data.items, nextCursor: data.nextCursor, hasMore: data.hasMore ?? false };
    },

    async push(
      puzzleId: string,
      payload: { readonly [key: string]: unknown },
      baseUpdatedAt?: string,
      opts?: { readonly keepalive?: boolean },
    ): Promise<PushResult> {
      const { data, error, response } = await client.PUT(
        '/v1/users/me/progress/{puzzleId}',
        {
          params: { path: { puzzleId } },
          credentials: 'include',
          keepalive: opts?.keepalive,
          body: { payload: payload as Record<string, unknown>, baseUpdatedAt },
        },
      );
      if (error && response.status === 409) return { kind: 'conflict', current: 'current' in error ? error.current : undefined };
      if (FINAL_REFUSALS.has(response.status)) return { kind: 'refused' };
      if (error) {
        const detail = error.detail ?? error.title ?? `HTTP ${response.status}`;
        throw new Error(`push progress failed: ${detail}`);
      }
      return { kind: 'ok', updatedAt: data.updatedAt };
    },
  };
}
