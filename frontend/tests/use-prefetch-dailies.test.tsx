import { renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { PuzzleRepository } from '@/application';
import type { Puzzle } from '@/domain';
import { usePrefetchDailies } from '@/ui/v2/usePrefetchDailies';

function recordingRepository() {
  const asked: Array<string | undefined> = [];
  const pending: Array<(p: Puzzle | null) => void> = [];
  const repository: PuzzleRepository = {
    fetchById: () => Promise.reject(new Error('unused')),
    fetchDaily: (date) => {
      asked.push(date);
      return new Promise((resolve) => pending.push(resolve));
    },
    listDailySummaries: () => Promise.resolve({ items: [], hasMore: false }),
  };
  const answer = async () => {
    pending.shift()?.(null);
    await vi.advanceTimersByTimeAsync(0);
  };
  return { repository, asked, answer };
}

function failOnceRepository() {
  const asked: Array<string | undefined> = [];
  const repository: PuzzleRepository = {
    fetchById: () => Promise.reject(new Error('unused')),
    fetchDaily: (date) => {
      asked.push(date);
      return asked.length === 1 ? Promise.reject(new Error('transient failure')) : Promise.resolve(null);
    },
    listDailySummaries: () => Promise.resolve({ items: [], hasMore: false }),
  };
  return { repository, asked };
}

describe('usePrefetchDailies', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
    Reflect.deleteProperty(navigator, 'connection');
  });

  it('loads the grids one at a time, in the given order', async () => {
    const { repository, asked, answer } = recordingRepository();
    renderHook(() => usePrefetchDailies(repository, ['2026-07-03', '2026-07-01']));
    expect(asked).toEqual([]);
    await vi.advanceTimersByTimeAsync(1_000);
    expect(asked).toEqual(['2026-07-03']);
    await answer();
    expect(asked).toEqual(['2026-07-03', '2026-07-01']);
  });

  it('carries on after one failure and gives up after two in a row', async () => {
    const asked: Array<string | undefined> = [];
    const failing = new Set(['2026-07-05', '2026-07-03', '2026-07-02']);
    const repository: PuzzleRepository = {
      ...recordingRepository().repository,
      fetchDaily: (date) => {
        asked.push(date);
        return failing.has(date ?? '') ? Promise.reject(new Error('offline')) : Promise.resolve(null);
      },
    };
    const dates = ['2026-07-05', '2026-07-04', '2026-07-03', '2026-07-02', '2026-07-01'];
    renderHook(() => usePrefetchDailies(repository, dates));
    await vi.advanceTimersByTimeAsync(1_000);
    expect(asked).toEqual(dates.slice(0, 4));
  });

  it('stops when the player leaves', async () => {
    const { repository, asked, answer } = recordingRepository();
    const { unmount } = renderHook(() => usePrefetchDailies(repository, ['2026-07-03', '2026-07-01']));
    await vi.advanceTimersByTimeAsync(1_000);
    unmount();
    await answer();
    expect(asked).toEqual(['2026-07-03']);
  });

  it('loads nothing ahead when the player asked to save data', async () => {
    Object.defineProperty(navigator, 'connection', { value: { saveData: true }, configurable: true });
    const { repository, asked } = recordingRepository();
    renderHook(() => usePrefetchDailies(repository, ['2026-07-03']));
    await vi.advanceTimersByTimeAsync(1_000);
    expect(asked).toEqual([]);
  });

  it('continues to the next date after a rejected fetch', async () => {
    const { repository, asked } = failOnceRepository();
    renderHook(() => usePrefetchDailies(repository, ['2026-07-03', '2026-07-01']));
    await vi.advanceTimersByTimeAsync(1_000);
    expect(asked).toEqual(['2026-07-03', '2026-07-01']);
  });
});
