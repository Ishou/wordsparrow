import { afterEach, describe, expect, it, vi } from 'vitest';
import type { KeptHome } from '@/application/session/HomeMemory';
import { localStorageHome } from '@/infrastructure/session/localStorageHome';
import { lastPlayed, playedKey, rememberPlayed } from '@/infrastructure/session/localStoragePlayed';

const KEY = 'wordsparrow.home';
const home: KeptHome = {
  player: 'u-1',
  subscriber: true,
  dailies: [{ id: 'd-1', date: '2026-12-26', gridNumber: 3, difficulty: null, totalLetterCells: 20 }],
  customs: [{ id: 'c-1', width: 11, height: 9, confirmWords: true, totalLetterCells: 60, createdAt: '2026-12-20T10:00:00Z' }],
  today: { iso: '2026-12-27', id: 'd-2', total: 20 },
  games: { count: 2 },
  playedTogether: true,
};

describe('localStorageHome', () => {
  afterEach(() => {
    vi.restoreAllMocks();
    window.localStorage.clear();
  });

  it('keeps each part apart from the others', () => {
    expect(localStorageHome.load()).toBeNull();
    const { games, ...rest } = home;
    localStorageHome.remember({ games });
    localStorageHome.remember(rest);
    expect(localStorageHome.load()).toEqual(home);
    localStorageHome.clear();
    expect(localStorageHome.load()).toBeNull();
  });

  it('drops what it cannot read and keeps the rest', () => {
    window.localStorage.setItem(KEY, JSON.stringify({ ...home, dailies: [...home.dailies, { id: 'x', date: 'demain' }], customs: 'none', today: { iso: 3 }, games: { count: 'a' }, playedTogether: 'yes' }));
    expect(localStorageHome.load()).toEqual({ player: 'u-1', subscriber: true, dailies: home.dailies, customs: [] });
  });

  it.each(['', 'null', '3', '"a"', '[]', '{', '{"dailies":{}}', '{"customs":[null,1,{"id":"c"}],"games":[]}'])('never fails on %s', (raw) => {
    window.localStorage.setItem(KEY, raw);
    const kept = localStorageHome.load();
    expect(kept?.dailies ?? []).toEqual([]);
    expect(kept?.customs ?? []).toEqual([]);
  });

  it('knows which grid was played last, even with a clock that went back', () => {
    rememberPlayed('a', 5_000);
    rememberPlayed('b', 1_000);
    expect(lastPlayed('b')).toBeGreaterThan(lastPlayed('a')!);
    rememberPlayed('b', 6_000);
    expect(lastPlayed('b')).toBe(5_001);
    rememberPlayed('b', 60_000);
    expect(lastPlayed('b')).toBe(60_000);
    for (let n = 0; n < 60; n += 1) rememberPlayed(`n-${n}`, 70_000);
    expect(lastPlayed('b')).toBeNull();
    window.localStorage.setItem(playedKey(), '["a"]');
    expect(lastPlayed('0')).toBeNull();
  });

  it('works without storage', () => {
    vi.spyOn(window, 'localStorage', 'get').mockImplementation(() => { throw new Error('blocked'); });
    localStorageHome.remember(home);
    expect(localStorageHome.load()).toBeNull();
  });
});
