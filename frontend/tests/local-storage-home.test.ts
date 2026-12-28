import { afterEach, describe, expect, it, vi } from 'vitest';
import type { KeptHome } from '@/application/session/HomeMemory';
import { clearKeptHome, localStorageHome } from '@/infrastructure/session/localStorageHome';

const KEY = 'wordsparrow.home';
const home: KeptHome = {
  player: 'u-1',
  subscriber: true,
  dailies: [{ id: 'd-1', date: '2026-12-26', gridNumber: 3, difficulty: null, totalLetterCells: 20 }],
  customs: [{ id: 'c-1', width: 11, height: 9, confirmWords: true, totalLetterCells: 60, createdAt: '2026-12-20T10:00:00Z' }],
  today: { iso: '2026-12-27', id: 'd-2', total: 20 },
  games: { width: 390, rows: [60, 80], seeAll: true },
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
    clearKeptHome();
    expect(localStorageHome.load()).toBeNull();
  });

  it('drops what it cannot read and keeps the rest', () => {
    window.localStorage.setItem(KEY, JSON.stringify({ ...home, dailies: [...home.dailies, { id: 'x', date: 'demain' }], customs: 'none', today: { iso: 3 }, games: { rows: ['a'] }, playedTogether: 'yes' }));
    expect(localStorageHome.load()).toEqual({ player: 'u-1', subscriber: true, dailies: home.dailies, customs: [] });
  });

  it.each(['', 'null', '3', '"a"', '[]', '{', '{"dailies":{}}', '{"customs":[null,1,{"id":"c"}],"games":[]}'])('never fails on %s', (raw) => {
    window.localStorage.setItem(KEY, raw);
    const kept = localStorageHome.load();
    expect(kept?.dailies ?? []).toEqual([]);
    expect(kept?.customs ?? []).toEqual([]);
  });

  it('works without storage', () => {
    vi.spyOn(window, 'localStorage', 'get').mockImplementation(() => { throw new Error('blocked'); });
    localStorageHome.remember(home);
    expect(localStorageHome.load()).toBeNull();
  });
});
