import { act, renderHook, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { DailySummary, PuzzleRepository } from '@/application';
import type { Puzzle } from '@/domain';
import type { HomeMemory } from '@/application/session/HomeMemory';
import { signedOutAuthClient } from '@/test/auth';
import { AuthProvider } from '@/ui/components/auth';
import { useHomeModel } from '@/ui/home/useHomeModel';
import { createInMemorySoloEntriesStore } from './fixtures/inMemorySoloEntriesStore';
import { fakeProgressSync } from './fixtures/fakeProgressSync';

const summary = (date: string): DailySummary => ({ id: date, date, gridNumber: 1, difficulty: null, totalLetterCells: 2 });
const puzzle = {
  id: '2026-09-26',
  cells: [0, 1].map((column) => ({ kind: 'letter', position: { row: 0, col: column } })),
} as unknown as Puzzle;

function repository(overrides: Partial<PuzzleRepository> = {}): PuzzleRepository {
  return {
    fetchById: () => Promise.reject(new Error('unused')),
    fetchDaily: vi.fn(async () => puzzle),
    listDailySummaries: vi.fn(async () => ({ items: ['2026-09-26', '2026-09-25', '2026-09-24'].map(summary), hasMore: false })),
    ...overrides,
  };
}

beforeEach(() => {
  vi.useFakeTimers({ shouldAdvanceTime: true, now: new Date('2026-09-26T10:00:00Z') });
});
afterEach(() => {
  vi.useRealTimers();
});

describe('useHomeModel', () => {
  it('shows the week at once, then today for a visitor who never played', async () => {
    const repo = repository();
    const store = createInMemorySoloEntriesStore();
    const { result } = renderHook(() => useHomeModel({ puzzleRepository: repo, soloEntriesStore: store }));
    expect(result.current.today).toEqual({ status: 'loading' });
    expect(result.current.week).toHaveLength(7);
    await waitFor(() => expect(result.current.action).toEqual({ kind: 'play' }));
    await waitFor(() => expect(result.current.listsLoading).toBe(false));
    expect(result.current.isNewPlayer).toBe(true);
    expect(result.current.catchUp.map((g) => g.date)).toEqual(['2026-09-25', '2026-09-24']);
    expect(repo.fetchDaily).toHaveBeenCalledTimes(1);
    expect(repo.listDailySummaries).toHaveBeenCalledTimes(1);
  });

  it('shows what it last knew at once when the player comes back', async () => {
    const repo = repository();
    const store = createInMemorySoloEntriesStore();
    const deps = { puzzleRepository: repo, soloEntriesStore: store };
    const first = renderHook(() => useHomeModel(deps));
    await waitFor(() => expect(first.result.current.today).toEqual({ status: 'none' }));
    await waitFor(() => expect(first.result.current.listsLoading).toBe(false));
    first.unmount();

    const { result } = renderHook(() => useHomeModel(deps));
    expect(result.current.today).toEqual({ status: 'none' });
    expect(result.current.listsLoading).toBe(false);
    expect(result.current.catchUp).toHaveLength(2);
    await act(async () => {});
  });

  it('moves to an unfinished grid when a sync brings today solved', async () => {
    const repo = repository();
    const store = createInMemorySoloEntriesStore();
    const sync = fakeProgressSync();
    store.save('2026-09-24', 0, 0, 'A');
    const { result } = renderHook(() => useHomeModel({ puzzleRepository: repo, soloEntriesStore: store, progressSyncService: sync }));
    await waitFor(() => expect(result.current.started).toHaveLength(1));
    expect(result.current.isNewPlayer).toBe(false);
    act(() => {
      store.lockCell('2026-09-26', 0, 0);
      store.lockCell('2026-09-26', 0, 1);
      store.saveElapsed('2026-09-26', 90);
      sync.announce();
    });
    expect(result.current.today).toEqual({ status: 'solved', seconds: 90 });
    expect(result.current.action).toMatchObject({ kind: 'finish-other', grid: { kind: 'daily', date: '2026-09-24', title: 'Jeudi 24', pct: 50 } });
  });

  it('retries after an error', async () => {
    const fetchDaily = vi.fn<PuzzleRepository['fetchDaily']>().mockRejectedValueOnce(new Error('offline')).mockResolvedValue(null);
    const repo = repository({ fetchDaily });
    const store = createInMemorySoloEntriesStore();
    const { result } = renderHook(() => useHomeModel({ puzzleRepository: repo, soloEntriesStore: store }));
    await waitFor(() => expect(result.current.today.status).toBe('error'));
    act(() => result.current.retryToday());
    expect(result.current.today.status).toBe('loading');
    await waitFor(() => expect(result.current.today.status).toBe('unavailable'));
  });

  it('asks for the new grid when midnight UTC passes on an open page', async () => {
    vi.setSystemTime(new Date('2026-09-26T23:59:30Z'));
    const repo = repository();
    const store = createInMemorySoloEntriesStore();
    const { result } = renderHook(() => useHomeModel({ puzzleRepository: repo, soloEntriesStore: store }));
    await waitFor(() => expect(result.current.today.status).toBe('none'));
    expect(result.current.minutesUntilNextGrid).toBe(1);
    act(() => void vi.advanceTimersByTime(60_000));
    expect(result.current.todayIso).toBe('2026-09-27');
    expect(repo.fetchDaily).toHaveBeenCalledTimes(2);
    await waitFor(() => expect(result.current.today.status).toBe('none'));
  });

  it('keeps for the next visit the four missed days shown and the one the main button offers', async () => {
    const days = Array.from({ length: 20 }, (_, i) => `2026-09-${26 - i}`.replace(/-(\d)$/, '-0$1'));
    const store = createInMemorySoloEntriesStore();
    for (const day of days.slice(0, 8)) for (const col of [0, 1]) store.lockCell(day, 0, col);
    const remember = vi.fn<HomeMemory['remember']>();
    const repo = repository({ listDailySummaries: async () => ({ items: days.map(summary), hasMore: false }) });
    renderHook(() => useHomeModel({ puzzleRepository: repo, soloEntriesStore: store, homeMemory: { load: () => null, remember, clear: () => {} } }), {
      wrapper: ({ children }) => <AuthProvider authClient={{ ...signedOutAuthClient(), whoami: async () => ({ userId: 'u-1', displayName: 'Mésange', role: 'player', capabilities: ['grilles:all'] }) }} getPseudonym={() => 'Mésange'}>{children}</AuthProvider>,
    });
    await waitFor(() => expect(remember).toHaveBeenCalledWith(expect.objectContaining({ dailies: expect.anything() })));
    const dailies = remember.mock.calls.flatMap(([part]) => (part.dailies ? [part.dailies] : [])).at(-1)!;
    expect(dailies.map(({ date }) => date).filter((date) => date < days[7]!)).toEqual(days.slice(8, 13));
  });
});
