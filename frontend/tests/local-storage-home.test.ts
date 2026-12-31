import { afterEach, describe, expect, it, vi } from 'vitest';
import type { LobbySummary } from '@/application/game';
import type { LobbyId } from '@/domain/game';
import { forgetGame, forgetReceived, rememberGames, rememberOpened, rememberReceived, type KeptHome } from '@/application/session/HomeMemory';
import { localStorageHome } from '@/infrastructure/session/localStorageHome';
import { localStorageSignIn } from '@/infrastructure/session/localStorageSignIn';
import { lastPlayed, playedKey, rememberPlayed } from '@/infrastructure/session/localStoragePlayed';
import type { Puzzle } from '@/domain';

const KEY = 'wordsparrow.home';
const home: KeptHome = {
  player: 'u-1',
  subscriber: true,
  dailies: [{ id: 'd-1', date: '2026-12-26', gridNumber: 3, difficulty: null, totalLetterCells: 20 }],
  customs: [{ id: 'c-1', width: 11, height: 9, confirmWords: true, totalLetterCells: 60, createdAt: '2026-12-20T10:00:00Z' }],
  today: { iso: '2026-12-27', id: 'd-2', total: 20 },
  games: { count: 2, last: { player: 'u-1', since: 5, list: [{ id: 'g-1' as LobbyId, state: 'IN_PROGRESS', playerCount: 2, lastActivityAt: '2026-12-27T10:00:00Z', progress: { solvedCells: 1, totalCells: 4 }, players: [{ self: true, seat: 0 }, { self: false }] }] } },
  received: [{ id: 'r-1', width: 9, height: 9, total: 40 }],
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
    window.localStorage.setItem(KEY, JSON.stringify({ ...home, dailies: [...home.dailies, { id: 'x', date: 'demain' }], customs: 'none', today: { iso: 3 }, games: { count: 'a' }, received: [{ id: 'r-2' }], playedTogether: 'yes' }));
    expect(localStorageHome.load()).toEqual({ player: 'u-1', subscriber: true, dailies: home.dailies, customs: [], received: [] });
  });

  it('drops a game it cannot read', () => {
    const last = home.games!.last!;
    const bad = [{ id: 'x' }, { ...last.list[0], state: 'NEW' }, { ...last.list[0], players: [null] }, { ...last.list[0], progress: 3 }];
    window.localStorage.setItem(KEY, JSON.stringify({ ...home, games: { count: 2, last: { ...last, list: [...bad, ...last.list] } } }));
    expect(localStorageHome.load()).toEqual(home);
  });

  it('keeps the twelve latest games, never a name, a title nor a code, until one is left', () => {
    const games = Array.from({ length: 14 }, (_, n) => ({ ...home.games!.last!.list[0], id: `g-${n}`, code: 'A2B3C4', title: 'Noël', players: [{ pseudonym: 'Léa', self: false }] }) as unknown as LobbySummary);
    rememberGames(localStorageHome, 'u-1', games);
    expect(window.localStorage.getItem(KEY)).not.toMatch(/A2B3C4|Noël|Léa/);
    forgetGame(localStorageHome, 'g-3');
    const { count, last } = localStorageHome.load()!.games!;
    expect([count, last!.list.map(({ id }) => id)]).toEqual([13, [0, 1, 2, 4, 5, 6, 7, 8, 9, 10, 11].map((n) => `g-${n}`)]);
  });

  it.each([['the same account', 'Mésange', 'u-1', true], ['another account', 'Merle', 'u-2', false], ['a guest', null, undefined, false]])('once %s is known to be there, keeps the games: %#', (_who, name, player, kept) => {
    localStorageHome.remember(home);
    localStorageSignIn.remember(name, player);
    expect(localStorageHome.load()!.games).toEqual(kept ? home.games : { count: 2 });
  });

  it.each(['', 'null', '3', '"a"', '[]', '{', '{"dailies":{}}', '{"customs":[null,1,{"id":"c"}],"games":[]}'])('never fails on %s', (raw) => {
    window.localStorage.setItem(KEY, raw);
    const kept = localStorageHome.load();
    expect(kept?.dailies ?? []).toEqual([]);
    expect(kept?.customs ?? []).toEqual([]);
  });

  it('keeps the twenty latest grids received, each once, until one is taken away', () => {
    const received = (n: number) => ({ id: `r-${n}`, width: 9, height: 9, total: 40 });
    for (let n = 1; n <= 21; n += 1) rememberReceived(localStorageHome, received(n));
    rememberReceived(localStorageHome, received(5));
    const ids = () => localStorageHome.load()!.received!.map(({ id }) => id);
    expect(ids().slice(0, 3)).toEqual(['r-5', 'r-21', 'r-20']);
    expect(ids()).toHaveLength(20);
    forgetReceived(localStorageHome, 'r-5');
    expect(ids()).not.toContain('r-5');
  });

  it('knows a past day or a custom grid once it was opened, but nothing of a visitor', () => {
    const puzzle = (id: string, own: object = {}) => ({ id, width: 9, height: 7, cells: [{ kind: 'letter' }, { kind: 'definition' }], ...own }) as unknown as Puzzle;
    rememberOpened(localStorageHome, puzzle('d-9'), '2026-12-09');
    expect(localStorageHome.load()).toBeNull();
    localStorageHome.remember(home);
    for (let time = 0; time < 2; time += 1) {
      rememberOpened(localStorageHome, puzzle('d-9'), '2026-12-09');
      rememberOpened(localStorageHome, puzzle('c-9', { custom: { confirmWords: false } }), undefined);
      rememberOpened(localStorageHome, puzzle('today'), undefined);
    }
    expect(localStorageHome.load()!.dailies).toEqual([...home.dailies, { id: 'd-9', date: '2026-12-09', gridNumber: 0, difficulty: null, totalLetterCells: 1 }]);
    expect(localStorageHome.load()!.customs).toMatchObject([{ id: 'c-9', width: 9, height: 7, confirmWords: false, totalLetterCells: 1 }, { id: 'c-1' }]);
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
