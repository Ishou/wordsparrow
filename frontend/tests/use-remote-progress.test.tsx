import { act, renderHook, waitFor } from '@testing-library/react';
import type { ReactNode } from 'react';
import { beforeEach, describe, expect, it } from 'vitest';
import type { AuthClient } from '@/application/auth';
import {
  createProgressSyncService,
  type ProgressSyncClient,
  type ProgressSyncService,
  type RemoteProgressEntry,
} from '@/application/progress';
import {
  batchSoloStore,
  listSoloPuzzleIds,
  loadSoloEntries,
  loadSoloLocalUpdatedAt,
  loadSoloPayload,
  replaceSoloPayload,
  saveSoloLetter,
} from '@/infrastructure/session/localStorageSolo';
import { AuthProvider } from '@/ui/components/auth/AuthProvider';
import { useRemoteProgress } from '@/ui/play/useRemoteProgress';

const SESSION = '01234567-89ab-7000-8000-000000000000';
const PUZZLE = '0190e3a4-7a2c-7c9e-8f1a-9b2d3e4f5a6b';

const entry = (letter: string): RemoteProgressEntry => ({
  puzzleId: PUZZLE,
  payload: { entries: [{ r: 0, c: 0, l: letter }], lockedCells: [], hintsUsed: 0, elapsedSeconds: 0 },
  updatedAt: '2026-12-01T00:00:00.000Z',
});

let pulls = 0;
let pushes: Array<string | undefined> = [];

function setup(remote: { one: Promise<RemoteProgressEntry | null>; all?: Promise<RemoteProgressEntry[]> }) {
  const client: ProgressSyncClient = {
    pull: () => {
      pulls += 1;
      return remote.one;
    },
    pullAll: () => remote.all ?? Promise.resolve([]),
    push: (_puzzleId, _payload, baseUpdatedAt) => {
      pushes.push(baseUpdatedAt);
      return Promise.resolve({ kind: 'ok', updatedAt: '2026-12-02T00:00:00.000Z' });
    },
  };
  const service = createProgressSyncService({
    client,
    blobStore: {
      loadPayload: loadSoloPayload,
      loadLocalUpdatedAt: loadSoloLocalUpdatedAt,
      replacePayload: replaceSoloPayload,
      listPuzzleIds: listSoloPuzzleIds,
      batch: batchSoloStore,
    },
    getSessionId: () => SESSION,
    pushPaceMs: 0,
    debounceMs: 0,
    reconciledStore: { load: () => 'u-1', save: () => {}, clear: () => {} },
  });
  return service;
}

const authClient = {
  whoami: () => Promise.resolve({ userId: 'u-1', displayName: 'Lapin 472', capabilities: [] }),
} as unknown as AuthClient;

function open(service: ProgressSyncService) {
  const wrapper = ({ children }: { children: ReactNode }) => (
    <AuthProvider authClient={authClient} getPseudonym={() => 'Renard 423'} progressSyncService={service}>
      {children}
    </AuthProvider>
  );
  return renderHook(() => useRemoteProgress(service, PUZZLE), { wrapper });
}

describe('useRemoteProgress', () => {
  beforeEach(() => {
    localStorage.clear();
    pulls = 0;
    pushes = [];
  });

  it('signals a reload once progress from another device arrives', async () => {
    const { result } = open(setup({ one: Promise.resolve(entry('A')) }));
    expect(result.current).toBe(0);
    await waitFor(() => expect(result.current).toBe(1));
    expect(loadSoloEntries(SESSION, PUZZLE)).toEqual([{ row: 0, column: 0, letter: 'A' }]);
  });

  it('leaves the open grid alone when the account holds nothing new', async () => {
    saveSoloLetter(SESSION, PUZZLE, 0, 0, 'A');
    const service = setup({ one: Promise.resolve(entry('A')) });
    const { result } = open(service);
    await waitFor(() => expect(service.getRevision()).toBe(1));
    expect(result.current).toBe(0);
  });

  it('still signals the change when the player types before the account answers', async () => {
    let answer: (entry: RemoteProgressEntry) => void = () => {};
    const service = setup({ one: new Promise((resolve) => (answer = resolve)) });
    const { result } = open(service);
    await waitFor(() => expect(pulls).toBe(1));
    saveSoloLetter(SESSION, PUZZLE, 0, 1, 'B');
    service.schedulePush(PUZZLE);
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(pushes).toEqual([]);
    await act(async () => answer(entry('A')));
    expect(result.current).toBe(1);
    await waitFor(() => expect(pushes.length).toBeGreaterThan(0));
    expect(pushes[0]).toBe(entry('A').updatedAt);
  });

  it('signals a reload when the full sync delivers the change first', async () => {
    const service = setup({ one: new Promise(() => {}), all: Promise.resolve([entry('A')]) });
    const { result } = open(service);
    await act(() => service.pullAndMergeAll());
    expect(result.current).toBe(1);
  });
});
