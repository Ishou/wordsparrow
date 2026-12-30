import { act, fireEvent, render, screen, within } from '@testing-library/react';
import { createMemoryHistory, createRouter, RouterProvider } from '@tanstack/react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { GameEvent } from '@/application/game';
import type { Instant, Lobby, PlayerId, Pseudonym, RaceStanding } from '@/domain/game';
import { AuthProvider } from '@/ui/components/auth';
import { Route as RootRoute } from '@/ui/routes/__root';
import { Route as AppLayoutRoute } from '@/ui/routes/app-layout';
import { Route as LobbyRoute } from '@/ui/routes/lobby.$lobbyId';

const NOW = Date.parse('2026-06-27T15:30:00Z');
const inMs = (ms: number) => new Date(NOW + ms).toISOString() as Instant;

const player = (id: string, name: string, seat: number) => ({ playerId: id, sessionId: id, pseudonym: name, joinedAt: inMs(0), seat });
const standing = (id: string, name: string, seat: number, percent: number, rank: number | null = null): RaceStanding =>
  ({ playerId: id as PlayerId, pseudonym: name as Pseudonym, seat, percent, rank, finishedAt: rank === null ? null : inMs(60_000), playing: rank === null });
const race = (mine: RaceStanding, theirs: RaceStanding) => ({ standings: [mine, theirs], nextStartAt: null });
const under = race(standing('me', 'Clea', 0, 0), standing('lea', 'Lea', 1, 40));
const theyWon = race(standing('me', 'Clea', 0, 0), standing('lea', 'Lea', 1, 100, 1));
const iWon = race(standing('me', 'Clea', 0, 100, 1), standing('lea', 'Lea', 1, 40));

const letter = (column: number) => ({ kind: 'letter', position: { row: 0, column }, letter: null });
const puzzle = {
  id: 'p1', title: 'Test', language: 'fr', width: 4, height: 1, hintsAllowed: 0, createdAt: inMs(0),
  cells: [{ kind: 'definition', position: { row: 0, column: 0 }, clues: [{ text: 'Affirmation', arrow: 'right' }] }, letter(1), letter(2), letter(3)],
};
const waiting = { id: '7gQ2xK9p', ownerSessionId: 'me', players: [player('me', 'Clea', 0), player('lea', 'Lea', 1)], state: 'WAITING', mode: 'RACE', gridConfig: { width: 4, height: 1 }, game: null, code: 'A2B3C4' };
const started = { type: 'gameStarted', puzzle, startedAt: inMs(3000) } as unknown as GameEvent;
const raceState = (now: ReturnType<typeof race>) => ({ type: 'raceState', race: now }) as unknown as GameEvent;

let wins = 0;

async function openLobby(lobby: unknown) {
  const handlers = new Set<(e: GameEvent) => void>();
  const gameClient = new Proxy({}, {
    get: (_, name) => {
      if (name === 'subscribeDrops') return () => () => {};
      if (name === 'subscribe') return (h: (e: GameEvent) => void) => { handlers.add(h); return () => handlers.delete(h); };
      if (name === 'subscribeConnectionState') return (h: (s: string) => void) => { h('connected'); return () => {}; };
      return name === 'connect' ? () => Promise.resolve() : () => {};
    },
  });
  const authClient = { whoami: () => Promise.resolve(null), signInUrl: () => '/' };
  const router = createRouter({
    routeTree: RootRoute.addChildren([AppLayoutRoute.addChildren([LobbyRoute])]),
    history: createMemoryHistory({ initialEntries: ['/lobby/7gQ2xK9p'] }),
    context: {
      authClient, gameClient, lobbyClient: { getLobby: () => Promise.resolve(lobby as Lobby) },
      getSession: () => ({ sessionId: 'me', pseudonym: 'Clea' }), setPseudonym: () => {},
      lobbyJoinCodeStash: { stash: () => {}, read: () => null, clear: () => {} },
      soundPlayer: { playWordValidated: () => {}, playVerifySweep: () => {}, playPuzzleSolved: () => { wins += 1; } },
    } as never,
  });
  const view = render(<AuthProvider authClient={authClient as never} getPseudonym={() => 'Clea'}><RouterProvider router={router} /></AuthProvider>);
  await act(async () => { await vi.advanceTimersByTimeAsync(50); });
  const send = (...events: GameEvent[]) => act(() => { for (const event of events) for (const handler of [...handlers]) handler(event); });
  return { ...view, send };
}
const wait = (ms: number) => act(async () => { await vi.advanceTimersByTimeAsync(ms); });
const cells = () => screen.queryAllByRole('textbox', { name: /^Ligne 1/ }) as HTMLInputElement[];
const type = (key: string) => fireEvent.keyDown(document.activeElement ?? document.body, { key });
const spoken = (how = 'polite') => [...document.querySelectorAll(`[aria-live=${how}]`)].map((region) => region.textContent).join('');
const racing = (now: ReturnType<typeof race>, state = 'IN_PROGRESS') =>
  ({ ...waiting, state, game: { puzzle, entries: [], lockedPositions: [], startedAt: inMs(-60_000), completedAt: null, race: now } });

beforeEach(() => { wins = 0; vi.useFakeTimers({ now: NOW }); });
afterEach(() => vi.useRealTimers());

describe('the start of a race', () => {
  it('counts 3, 2, 1 without a clue nor a key, then gives the grid with its first cell in hand', async () => {
    const { send } = await openLobby(waiting);
    send(started, raceState(under));
    expect(screen.getByText('3')).toBeInTheDocument();
    expect(within(screen.getByRole('list', { name: 'Joueurs' })).getAllByRole('listitem').map((li) => li.textContent)).toEqual(['CToi', 'LLea']);
    expect(spoken()).toBe('La course part dans 3 secondes');
    await wait(2900);
    expect(screen.getByText('1')).toBeInTheDocument();
    expect(screen.queryByText('Affirmation')).toBeNull();
    type('a');
    await wait(150);
    expect(screen.getAllByText('Affirmation').length).toBeGreaterThan(0);
    expect(cells()[0]).toHaveFocus();
    expect(cells().map(({ value }) => value)).toEqual(['', '', '']);
    expect(screen.getByRole('timer', { name: 'Temps 00:00' })).toBeInTheDocument();
    expect(spoken('assertive')).toBe('C’est parti');
    await wait(500);
    expect(spoken()).toContain('Affirmation');
    type('a');
    expect(cells()[0]).toHaveValue('A');
    await wait(2000);
    expect(screen.getByRole('timer', { name: 'Temps 00:02' })).toBeInTheDocument();
  });

  it('lets a player who arrives during the race straight in', async () => {
    await openLobby(racing(under));
    expect(cells()).toHaveLength(3);
    expect(spoken('assertive')).toBe('');
    expect(screen.queryByRole('progressbar')).toBeNull();
  });

  it('leaves my words green, in nobody’s colour', async () => {
    const { container, send } = await openLobby(racing(under));
    send({ type: 'wordLocked', positions: [{ row: 0, column: 1 }], lockedBy: 'me' } as unknown as GameEvent);
    expect(cells()[0]).toHaveAttribute('readonly');
    expect(container.querySelector('[data-row][style]')).toBeNull();
  });

  it('calls the next one a new race', async () => {
    const { send } = await openLobby(racing(theyWon, 'COMPLETED'));
    send({ ...started, startedAt: new Date(Date.now() + 3000).toISOString() } as GameEvent, raceState(under));
    expect(screen.getAllByText('Nouvelle course').length).toBeGreaterThan(0);
  });
});

describe('another grid under the same screen', () => {
  it.each(['RACE', 'TOGETHER'])('starts empty after a cut that hid the end of the former one: %s', async (mode) => {
    const { send } = await openLobby({ ...racing(under), mode });
    type('a');
    expect(cells()[0]).toHaveValue('A');
    const next = racing(under);
    send({ type: 'lobbyState', ...next, mode, game: { ...next.game, puzzle: { ...puzzle, id: 'p2' } } } as unknown as GameEvent);
    expect(cells().map(({ value }) => value)).toEqual(['', '', '']);
  });
});

describe('a race somebody else has won', () => {
  it('leaves a player who has not finished on their grid, and tells them once', async () => {
    const { send } = await openLobby(racing(under));
    expect(screen.queryByRole('button', { name: 'Voir le résultat' })).toBeNull();
    type('a');
    send(raceState(theyWon));
    expect(screen.getByText('Lea a gagné. Tu peux finir ta grille.')).toBeInTheDocument();
    expect(cells()[1]).toHaveFocus();
    expect(wins).toBe(0);
    await wait(3900);
    expect(screen.getByText('Lea a gagné. Tu peux finir ta grille.')).toBeInTheDocument();
  });

  it('keeps the letters and the cell in hand of who goes to see the result', async () => {
    const { send } = await openLobby(racing(under));
    type('a');
    type('b');
    type('ArrowLeft');
    send(raceState(theyWon));
    fireEvent.click(screen.getByRole('button', { name: 'Voir le résultat' }));
    expect(cells()).toHaveLength(0);
    fireEvent.click(screen.getByRole('button', { name: 'Finir ma grille' }));
    expect(cells().map(({ value }) => value)).toEqual(['A', 'B', '']);
    expect(cells()[1]).toHaveFocus();
    expect(screen.queryByText('Lea a gagné. Tu peux finir ta grille.')).toBeNull();
  });

  it('opens on the grid again after a reload, and on the result once finished or for a late player', async () => {
    const { unmount } = await openLobby(racing(theyWon, 'COMPLETED'));
    expect(cells()).toHaveLength(3);
    unmount();
    const late = await openLobby(racing({ standings: [theyWon.standings[1]!], nextStartAt: null }, 'COMPLETED'));
    expect(cells()).toHaveLength(0);
    late.unmount();
    await openLobby(racing(iWon, 'COMPLETED'));
    expect(cells()).toHaveLength(0);
    expect(screen.queryByRole('button', { name: 'Finir ma grille' })).toBeNull();
    expect(wins).toBe(0);
  });

  it('plays the sound of the win for my own finish', async () => {
    const { send } = await openLobby(racing(under));
    send({ type: 'gameSolved', durationMs: 60_000, finalEntries: [] } as unknown as GameEvent, raceState(iWon));
    expect(wins).toBe(1);
    expect(cells()).toHaveLength(0);
  });
});
