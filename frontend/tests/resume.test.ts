import { act, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { LobbySummary } from '@/application/game';
import type { StartedGrid } from '@/ui/home/homeModel';
import { heldOrder, isMissed, resumeEntries } from '@/ui/resume/resumeModel';
import { useResume, type ResumeSources } from '@/ui/resume/useResume';

const NOW = new Date('2026-12-30T12:00:00Z');
const hour = (h: number) => NOW.getTime() - h * 3_600_000;
const grid = (date: string, h: number, pct = 40): StartedGrid => ({ kind: 'daily', date, title: date, pct, at: hour(h) });
const game = (id: string, h: number, over: Partial<LobbySummary> = {}): LobbySummary => ({ id, state: 'IN_PROGRESS', lastActivityAt: new Date(hour(h)).toISOString(), progress: { solvedCells: 1, totalCells: 10 }, ...over }) as unknown as LobbySummary;
const answered = (...list: LobbySummary[]) => ({ list, loading: false, failed: false });
const LOADING = { list: [], loading: true, failed: false };

beforeEach(() => { vi.useFakeTimers({ now: NOW }); });
afterEach(() => { vi.useRealTimers(); });

const open = (initialProps: ResumeSources) => {
  const { result, rerender } = renderHook(useResume, { initialProps });
  return { keys: () => (result.current.waiting ? 'waiting' : result.current.entries.map(({ key }) => key)), rerender };
};

it('mixes grids and games, last played first', () => {
  expect(resumeEntries([grid('d1', 1), grid('d5', 5)], [game('g3', 3), game('g9', 9)]).map(({ key }) => key)).toEqual(['d1', 'g3', 'd5', 'g9']);
});

it('puts a game without a date it can read last', () => {
  expect(resumeEntries([grid('d1', 1)], [game('g', 0, { lastActivityAt: '' })]).map(({ key }) => key)).toEqual(['d1', 'g']);
});

it('keeps places and adds at the end', () => {
  expect(heldOrder(['a', 'b'], resumeEntries([grid('c', 1), grid('b', 2)], []))).toEqual(['a', 'b', 'c']);
});

describe('useResume', () => {
  it('leaves out finished games, not a race still to finish', () => {
    const { keys } = open({ started: [], startedLoading: false, games: answered(game('done', 1, { state: 'COMPLETED' }), game('race', 2, { state: 'COMPLETED', stillToFinish: true })) });
    expect(keys()).toEqual(['race']);
  });

  it('shows nothing before both sources have answered', () => {
    const { keys, rerender } = open({ started: [grid('d1', 1)], startedLoading: true, games: LOADING });
    expect(keys()).toBe('waiting');
    rerender({ started: [grid('d1', 1)], startedLoading: false, games: LOADING });
    expect(keys()).toBe('waiting');
    rerender({ started: [grid('d1', 1)], startedLoading: false, games: answered(game('g0', 0)) });
    expect(keys()).toEqual(['g0', 'd1']);
  });

  it('holds the order when a friend plays, and still tells how far the game is', () => {
    const { result, rerender } = renderHook(useResume, { initialProps: { started: [grid('d1', 1)], startedLoading: false, games: answered(game('g3', 3)) } as ResumeSources });
    const later = game('g3', 0, { progress: { solvedCells: 9, totalCells: 10 } });
    rerender({ started: [grid('d1', 1)], startedLoading: false, games: answered(later) });
    expect(result.current.entries.map(({ key }) => key)).toEqual(['d1', 'g3']);
    expect(result.current.entries[1]).toMatchObject({ game: later });
  });

  it('stops waiting for slow games after three seconds; they then come after the grids', () => {
    const { keys, rerender } = open({ started: [grid('d5', 5)], startedLoading: false, games: LOADING });
    act(() => void vi.advanceTimersByTime(2_900));
    expect(keys()).toBe('waiting');
    act(() => void vi.advanceTimersByTime(200));
    expect(keys()).toEqual(['d5']);
    rerender({ started: [grid('d5', 5)], startedLoading: false, games: answered(game('g0', 0)) });
    expect(keys()).toEqual(['d5', 'g0']);
  });

  it('puts what comes late before the days never opened', () => {
    const missed = [{ kind: 'daily', date: 'm1', title: 'm1', pct: 0 } as StartedGrid];
    const props = { startedLoading: false, missed, fillTo: 9 };
    const { keys, rerender } = open({ ...props, started: [grid('d5', 5)], games: LOADING, awaitGames: false });
    rerender({ ...props, started: [grid('d5', 5), grid('d6', 6)], games: answered(game('g0', 0)) });
    expect(keys()).toEqual(['d5', 'g0', 'd6', 'm1']);
  });

  it('holds the place of the games before the days never opened', () => {
    const missed = [{ kind: 'daily', date: 'm1', title: 'm1', pct: 0 } as StartedGrid];
    const { result } = renderHook(useResume, { initialProps: { started: [], startedLoading: false, missed, fillTo: 9, games: { list: [], loading: false, failed: true } } });
    expect(result.current.place).toBe(0);
  });

  it('fills what is left with missed days, after everything else', () => {
    const missed = ['m1', 'm2', 'm3'].map((date): StartedGrid => ({ kind: 'daily', date, title: date, pct: 0 }));
    const { result } = renderHook(useResume, { initialProps: { started: [grid('d5', 5)], startedLoading: false, games: answered(game('g9', 9)), missed, fillTo: 4 } });
    expect(result.current.entries.map((entry) => [entry.key, isMissed(entry)])).toEqual([['d5', false], ['g9', false], ['m1', true], ['m2', true]]);
  });

  it('holds the second place for games out of reach, and gives it to the first that comes', () => {
    const started = [grid('d5', 5), grid('d6', 6)];
    const { result, rerender } = renderHook(useResume, { initialProps: { started, startedLoading: false, games: { list: [], loading: false, failed: true } } as ResumeSources });
    expect(result.current.place).toBe(1);
    rerender({ started, startedLoading: false, games: answered(game('g0', 0), game('g1', 1)) });
    expect(result.current.entries.map(({ key }) => key)).toEqual(['d5', 'g0', 'd6', 'g1']);
    expect(result.current.place).toBeNull();
  });

  it('holds no place where no game is expected', () => {
    const { result } = renderHook(useResume, { initialProps: { started: [grid('d5', 5)], startedLoading: false, games: { list: [], loading: false, failed: true }, awaitGames: false } });
    expect(result.current.place).toBeNull();
  });

  it('closes that place when there is no game', () => {
    const { result, rerender } = renderHook(useResume, { initialProps: { started: [], startedLoading: false, games: { list: [], loading: false, failed: true } } as ResumeSources });
    expect(result.current).toMatchObject({ entries: [], place: 0 });
    rerender({ started: [], startedLoading: false, games: answered() });
    expect(result.current).toMatchObject({ entries: [], place: null });
  });

  it('does not wait for games nobody expects, nor for games that failed', () => {
    expect(open({ started: [grid('d5', 5)], startedLoading: false, games: LOADING, awaitGames: false }).keys()).toEqual(['d5']);
    expect(open({ started: [grid('d5', 5)], startedLoading: false, games: { list: [], loading: false, failed: true } }).keys()).toEqual(['d5']);
  });
});

describe('the list of the last visit', () => {
  const missed = ['m1', 'm2', 'm3', 'm4'].map((date): StartedGrid => ({ kind: 'daily', date, title: date, pct: 0 }));
  const last = (...list: LobbySummary[]) => ({ ...answered(...list), last: true as const });
  const base = { startedLoading: false, missed, fillTo: 4 };
  const show = (initialProps: ResumeSources) => {
    const { result, rerender } = renderHook(useResume, { initialProps });
    return { rerender, lines: () => (result.current.waiting ? 'waiting' : result.current.entries.map(({ key, gone }) => (gone ? `${key} gone` : key))), steady: () => result.current.steady };
  };

  it('shows at once, and what is new comes after everything, the days never opened included', () => {
    const { lines, steady, rerender } = show({ ...base, started: [grid('d5', 5)], games: last(game('g3', 3)) });
    expect([lines(), steady()]).toEqual([['g3', 'd5', 'm1', 'm2'], 4]);
    rerender({ ...base, started: [grid('d5', 5), grid('d6', 2)], games: answered(game('new', 0), game('g3', 1)) });
    expect([lines(), steady()]).toEqual([['g3', 'd5', 'm1', 'm2', 'new', 'd6'], 4]);
  });

  it('keeps the place of what is gone, and tells of a finished game what it became', () => {
    const { lines, rerender } = show({ ...base, started: [grid('d5', 5), grid('d6', 6)], games: last(game('g3', 3), game('g4', 4)) });
    const done = game('g4', 0, { state: 'COMPLETED' });
    rerender({ ...base, started: [grid('d6', 6)], games: answered(done) });
    expect(lines()).toEqual(['g3 gone', 'g4', 'd5 gone', 'd6']);
  });

  it('goes back to the placeholders once it is known to be somebody else’s', () => {
    const { lines, rerender } = show({ ...base, started: [grid('d5', 5)], games: last(game('g3', 3)) });
    rerender({ ...base, started: [grid('d5', 5)], games: LOADING });
    expect(lines()).toBe('waiting');
    rerender({ ...base, started: [grid('d5', 5)], games: answered(game('mine', 9)) });
    expect(lines()).toEqual(['d5', 'mine', 'm1', 'm2']);
  });
});
