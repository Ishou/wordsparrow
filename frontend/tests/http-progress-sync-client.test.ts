import { describe, expect, it } from 'vitest';
import { createHttpProgressSyncClient } from '@/infrastructure/api/identity/HttpProgressSyncClient';

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json' },
  });
}

describe('HttpProgressSyncClient.push keepalive forwarding', () => {
  // openapi-fetch builds a Request and calls fetch(request), so keepalive lands on the Request, not a second init arg.
  const keepaliveOf = (input: RequestInfo | URL, init?: RequestInit): boolean | undefined =>
    input instanceof Request ? input.keepalive : init?.keepalive;

  it('forwards keepalive:true to fetch when requested (unload flush)', async () => {
    let seen: boolean | undefined;
    const fakeFetch: typeof globalThis.fetch = async (input, init) => {
      seen = keepaliveOf(input, init);
      return jsonResponse({ updatedAt: '2026-06-28T10:00:00.000Z' });
    };
    const client = createHttpProgressSyncClient({ baseUrl: 'https://auth.test', fetch: fakeFetch });

    await client.push('p1', { entries: [] }, undefined, { keepalive: true });

    expect(seen).toBe(true);
  });

  it('does not set keepalive on a normal push', async () => {
    let seen: boolean | undefined;
    const fakeFetch: typeof globalThis.fetch = async (input, init) => {
      seen = keepaliveOf(input, init);
      return jsonResponse({ updatedAt: '2026-06-28T10:00:00.000Z' });
    };
    const client = createHttpProgressSyncClient({ baseUrl: 'https://auth.test', fetch: fakeFetch });

    await client.push('p1', { entries: [] });

    expect(seen).toBeFalsy();
  });
});

describe('HttpProgressSyncClient answers', () => {
  const entry = { puzzleId: 'p1', payload: {}, updatedAt: '2026-06-28T10:00:00.000Z' };
  const answering = (body: unknown, status = 200) => {
    const urls: string[] = [];
    const client = createHttpProgressSyncClient({
      baseUrl: 'https://auth.test',
      fetch: async (input) => {
        urls.push((input as Request).url);
        return jsonResponse(body, status);
      },
    });
    return { client, urls };
  };

  it('asks for the changes since the cursor', async () => {
    const { client, urls } = answering({ items: [entry], nextCursor: 'c2', hasMore: true });
    expect(await client.changes('c1')).toEqual({ items: [entry], nextCursor: 'c2', hasMore: true });
    expect(urls).toEqual(['https://auth.test/v1/users/me/progress?cursor=c1&limit=200']);
  });

  it('takes a full list from a server without cursors as complete', async () => {
    expect(await answering({ items: [entry] }).client.changes()).toEqual({ items: [entry], hasMore: false });
  });

  it('reports a refused cursor, and fails on any other error', async () => {
    expect(await answering({ title: 'invalid_cursor' }, 400).client.changes('old')).toBeNull();
    await expect(answering({ title: 'invalid' }, 400).client.changes()).rejects.toThrow('invalid');
    await expect(answering({ title: 'down' }, 503).client.changes('c1')).rejects.toThrow('down');
  });

  it('tells a conflict, a final refusal and a passing failure apart', async () => {
    expect(await answering({ title: 'stale_base', current: entry }, 409).client.push('p1', {})).toEqual({ kind: 'conflict', current: entry });
    expect(await answering({ title: 'quota_exceeded' }, 403).client.push('p1', {})).toEqual({ kind: 'refused' });
    await expect(answering({ title: 'too_many_requests' }, 429).client.push('p1', {})).rejects.toThrow('too_many_requests');
  });
});
