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
const without = (lobby: ReturnType<typeof race>) => ({ ...lobby, standings: [{ ...lobby.standings[0]!, playing: false, gaveUp: true }, lobby.standings[1]!] });
const waiting = { id: '7gQ2xK9p', ownerSessionId: 'me', players: [player('me', 'Clea', 0), player('lea', 'Lea', 1)], state: 'WAITING', mode: 'RACE', gridConfig: { width: 4, height: 1 }, game: null, code: 'A2B3C4' };
const started = { type: 'gameStarted', puzzle, startedAt: inMs(3000) } as unknown as GameEvent;
const raceState = (now: ReturnType<typeof race>) => ({ type: 'raceState', race: now }) as unknown as GameEvent;

let wins = 0;
let sent: unknown[][] = [];
let tracked: string[] = [];
let properties: Array<string | undefined> = [];
let drop = () => {};
let connection: (state: string) => void = () => {};

async function openLobby(lobby: unknown) {
  const handlers = new Set<(e: GameEvent) => void>();
  const gameClient = new Proxy({}, {
    get: (_, name) => {
      if (name === 'subscribeDrops') return (h: () => void) => { drop = () => act(h); return () => {}; };
      if (name === 'subscribe') return (h: (e: GameEvent) => void) => { handlers.add(h); return () => handlers.delete(h); };
      if (name === 'subscribeConnectionState') return (h: (s: string) => void) => { connection = (now) => act(() => h(now)); h('connected'); return () => {}; };
      return name === 'connect' ? () => Promise.resolve() : (...args: unknown[]) => { sent.push([name, ...args]); };
    },
  });
  const authClient = { whoami: () => Promise.resolve(null), signInUrl: () => '/' };
  const router = createRouter({
    routeTree: RootRoute.addChildren([AppLayoutRoute.addChildren([LobbyRoute])]),
    history: createMemoryHistory({ initialEntries: ['/lobby/7gQ2xK9p'] }),
    context: {
      analytics: { trackEvent: (_category: string, action: string, name?: string) => { tracked.push(action); properties.push(name); } },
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

beforeEach(() => { wins = 0; tracked = []; properties = []; sent = []; vi.useFakeTimers({ now: NOW }); });
afterEach(() => vi.useRealTimers());

describe('the start of a race', () => {
  it('counts 3, 2, 1 without a clue nor a key, then gives the grid with its first cell in hand', async () => {
    const { send } = await openLobby(waiting);
    send(started, raceState(under));
    expect(screen.getByText('3')).toBeInTheDocument();
    // No new version may load from here on.
    expect(document.querySelector('[data-grid-view]')).not.toBeNull();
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

  it('offers to invite from the start, and says so when there is no code to share yet', async () => {
    await openLobby({ ...racing(under), code: undefined });
    fireEvent.click(screen.getByRole('button', { name: 'Options de la grille' }));
    await wait(50);
    fireEvent.click(within(screen.getByRole('dialog', { name: 'Options de la grille' })).getByText('Inviter'));
    await wait(50);
    expect(screen.getByTestId('toast')).toHaveTextContent('Impossible de copier le lien.');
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

  it('counts a finished grid for my own finish only', async () => {
    const { send } = await openLobby(racing(under));
    type('a');
    send(raceState(theyWon));
    expect(tracked).toEqual(['grid_started:v1']);
    send({ type: 'gameSolved', durationMs: 60_000, finalEntries: [] } as unknown as GameEvent);
    send(raceState(race(standing('me', 'Clea', 0, 100, 2), theyWon.standings[1]!)));
    expect(tracked).toEqual(['grid_started:v1', 'grid_finished:v1']);
  });
});

describe('coming back into a race', () => {
  const written = (value: string, column = 1) => ({ row: 0, column, letter: value, sessionId: 'me', writtenAt: inMs(0) });
  const joined = (...entries: unknown[]) => ({ type: 'lobbyState', ...racing(under), game: { ...racing(under).game, entries } }) as unknown as GameEvent;

  it('puts the cursor after my letters, which come once I have proved who I am', async () => {
    const { send } = await openLobby(racing(under));
    expect(cells()[0]).toHaveFocus();
    send(joined(written('O')));
    expect(cells()[1]).toHaveFocus();
    type('u');
    expect(cells().map(({ value }) => value)).toEqual(['O', 'U', '']);
    send(joined(written('O'), written('U', 2)));
    expect(cells()[2]).toHaveFocus();
  });

  it.each([['written', () => type('u'), 1], ['moved', () => { type('ArrowRight'); type('ArrowRight'); }, 2]])('leaves the cursor of a player who has already %s', async (_what, act_, column) => {
    const { send } = await openLobby(racing(under));
    act_();
    expect(cells()[column]).toHaveFocus();
    send(joined(written('U')));
    expect(cells()[column]).toHaveFocus();
  });

  it('keeps my letters and my cell through a cut, whose first snapshot holds none', async () => {
    const { send } = await openLobby(racing(under));
    type('a');
    type('b');
    connection('reconnecting');
    connection('connected');
    send(joined());
    expect(cells().map(({ value }) => value)).toEqual(['A', 'B', '']);
    send(joined(written('A'), written('B', 2)));
    expect(cells().map(({ value }) => value)).toEqual(['A', 'B', '']);
    expect(cells()[2]).toHaveFocus();
  });

  it('opens on the next clue when my letters fill the first', async () => {
    const at = (cell: { position: { column: number } }) => ({ ...cell, position: { row: 1, column: cell.position.column } });
    const two = { ...puzzle, height: 2, cells: [...puzzle.cells, ...puzzle.cells.map(at)] };
    const { send } = await openLobby({ ...racing(under), game: { ...racing(under).game, puzzle: two } });
    const { game, ...rest } = racing(under);
    send({ type: 'lobbyState', ...rest, game: { ...game, puzzle: two, entries: [written('O'), written('U', 2), written('I', 3)] } } as unknown as GameEvent);
    expect(document.activeElement).toHaveAccessibleName(/^Ligne 2, colonne 2/);
  });

  it('never moves the cursor of a shared game', async () => {
    const { send } = await openLobby({ ...racing(under), mode: 'TOGETHER' });
    send({ ...joined(written('O')), mode: 'TOGETHER' } as GameEvent);
    expect(cells()[0]).toHaveFocus();
  });

  it('takes the letters of the server when they are newer than those I left', async () => {
    const { send } = await openLobby(racing(theyWon, 'COMPLETED'));
    type('a');
    fireEvent.click(screen.getByRole('button', { name: 'Voir le résultat' }));
    const now = racing(theyWon, 'COMPLETED');
    send({ type: 'lobbyState', ...now, game: { ...now.game, entries: [written('A'), written('B', 2)] } } as unknown as GameEvent);
    fireEvent.click(screen.getByRole('button', { name: 'Finir ma grille' }));
    expect(cells().map(({ value }) => value)).toEqual(['A', 'B', '']);
  });
});

describe('the race after one whose result I am looking at', () => {
  it('opens on its own empty grid', async () => {
    const { send } = await openLobby(racing(theyWon, 'COMPLETED'));
    type('a');
    fireEvent.click(screen.getByRole('button', { name: 'Voir le résultat' }));
    send({ ...started, puzzle: { ...puzzle, id: 'p2' }, startedAt: new Date(Date.now() + 3000).toISOString() } as unknown as GameEvent, raceState(under));
    await wait(3100);
    expect(cells().map(({ value }) => value)).toEqual(['', '', '']);
    expect(cells()[0]).toHaveFocus();
  });
});

describe('a cut of the connection during a race', () => {
  const lost = 'Connexion perdue — reconnexion en cours…';
  const toast = () => screen.queryByTestId('toast')?.textContent ?? '';

  it('shows at the result as well, and follows the player back to their grid', async () => {
    await openLobby(racing(theyWon, 'COMPLETED'));
    fireEvent.click(screen.getByRole('button', { name: 'Voir le résultat' }));
    connection('reconnecting');
    await wait(5100);
    expect(toast()).toContain(lost);
    fireEvent.click(screen.getByRole('button', { name: 'Finir ma grille' }));
    await wait(500);
    expect(screen.getByTestId('connection-notice')).toBeInTheDocument();
    expect(toast()).toBe('');
    fireEvent.click(screen.getByRole('button', { name: 'Voir le résultat' }));
    await wait(100);
    expect(toast()).toContain(lost);
  });
});

it('keeps the clock of the server, whatever the time of this device', async () => {
  const { send } = await openLobby(waiting);
  // This device is a minute ahead.
  send({ ...started, startedAt: inMs(3000 - 60_000) } as GameEvent, raceState(under));
  await wait(5000);
  expect(screen.getByRole('timer', { name: 'Temps 00:02' })).toBeInTheDocument();
});

it.each([['RACE', 0], ['TOGETHER', 1]])('shows the cursors of the others in a shared game only: %s', async (mode, count) => {
  const { container, send } = await openLobby({ ...racing(under), mode, game: { ...racing(under).game, ...(mode === 'RACE' ? {} : { race: undefined }) } });
  send({ type: 'presenceUpdated', sessionId: 'lea', row: 0, column: 2, direction: 'across', updatedAt: inMs(0) } as unknown as GameEvent);
  expect(container.querySelectorAll('[data-cursor]')).toHaveLength(count);
});

describe('a player who gives up', () => {
  it('leaves their grid for the result before anybody has won, without the sound of a win', async () => {
    const { send } = await openLobby(racing(under));
    send(raceState(without(under)));
    expect(cells()).toHaveLength(0);
    expect(screen.getByRole('heading', { level: 1, name: 'Tu as abandonné' })).toHaveFocus();
    send(raceState(without(theyWon)));
    expect(screen.getByRole('heading', { level: 1, name: 'Lea a gagné' })).toBeInTheDocument();
    expect(wins).toBe(0);
  });

  it('finds the result again after a reload', async () => {
    await openLobby(racing(without(under)));
    expect(screen.getByRole('heading', { level: 1, name: 'Tu as abandonné' })).toBeInTheDocument();
  });
});

describe('a race the host cuts short', () => {
  const byLea = (now: ReturnType<typeof race>, state?: string) => ({ ...racing(now, state), ownerSessionId: 'lea' });
  const next = { ...started, startedAt: inMs(3050) } as GameEvent;

  it('says who did it, then when the next one starts', async () => {
    const { send } = await openLobby(byLea(under));
    send(next);
    expect(screen.getByText('Lea passe à la course suivante')).toBeInTheDocument();
    expect(screen.queryByText('La même grille pour chacun')).toBeNull();
    expect(screen.getAllByText('Nouvelle course').length).toBeGreaterThan(0);
    expect(spoken()).toBe('Lea passe à la course suivante. La course part dans 3 secondes');
  });

  it.each([
    ['to the host, who knows', racing(under)],
    ['once the race is won', byLea(theyWon, 'COMPLETED')],
    ['when nobody played any more', byLea(race({ ...under.standings[0]!, playing: false, gaveUp: true }, { ...under.standings[1]!, playing: false }))],
  ])('does not say it %s', async (_when, lobby) => {
    const { send } = await openLobby(lobby);
    send(next);
    expect(screen.getByText('La même grille pour chacun')).toBeInTheDocument();
    expect(spoken()).toBe('La course part dans 3 secondes');
  });
});

describe('a finished game whose host has left for good', () => {
  const taken = (owner: string | null) => ({ type: 'ownershipChanged', lobbyId: '7gQ2xK9p', newOwnerSessionId: owner, newOwnerUserId: owner }) as unknown as GameEvent;
  const together = { ...racing(under, 'COMPLETED'), mode: 'TOGETHER', game: { ...racing(under).game, race: undefined, completedAt: inMs(-2_000) } };
  const names = () => screen.getAllByRole('button').map((b) => b.textContent);

  it.each([
    ['a race', racing(iWon, 'COMPLETED'), ['Rejouer la course', 'Revenir au salon', 'Retour à l’accueil', 'Revoir la grille']],
    ['a shared game', together, ['Rejouer ensemble', 'Revenir au salon', 'Retour à l’accueil', 'Revoir la grille']],
  ])('is taken over from its result, then started again: %s', async (_what, lobby, mine) => {
    const { send } = await openLobby({ ...lobby, ownerSessionId: 'lea' });
    expect(names()).toEqual(['Retour à l’accueil', 'Revoir la grille']);
    send(taken(null));
    expect(spoken()).toBe('Cette partie n’a plus d’hôte');
    expect(screen.getAllByText('Cette partie n’a plus d’hôte').length).toBe(2);
    expect(names()).toEqual(['Reprendre la partie', 'Retour à l’accueil', 'Revoir la grille']);
    expect(screen.queryByText(/dans \d+ s/)).toBeNull();
    expect(screen.queryByText('Hôte')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Reprendre la partie' }));
    await wait(300);
    expect(screen.getByRole('dialog', { name: 'Connecte-toi pour reprendre la partie' })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Plus tard' }));
    await wait(500);
    screen.getByRole('button', { name: 'Reprendre la partie' }).focus();
    send(taken('me'));
    expect(names()).toEqual(mine);
    expect(screen.getByRole('heading', { level: 1 })).toHaveFocus();
  });

  it.each(['TOGETHER', 'RACE'])('is taken over from its waiting room: %s', async (mode) => {
    const { send } = await openLobby({ ...waiting, mode, ownerSessionId: 'lea' });
    expect(screen.queryByRole('button', { name: 'Reprendre la partie' })).toBeNull();
    send(taken(null));
    expect(spoken()).toBe('Cette partie n’a plus d’hôte');
    expect(screen.getByRole('heading', { level: 2, name: 'Cette partie n’a plus d’hôte' })).toBeInTheDocument();
    expect(screen.queryByText(/va lancer/)).toBeNull();
    expect(screen.queryByText('Hôte')).toBeNull();
    const claim = screen.getByRole('button', { name: 'Reprendre la partie' });
    fireEvent.click(claim);
    await wait(300);
    fireEvent.click(within(screen.getByRole('dialog', { name: 'Connecte-toi pour reprendre la partie' })).getByRole('button', { name: 'Plus tard' }));
    await wait(500);
    claim.focus();
    send(taken('me'));
    expect(screen.getByRole('button', { name: /^Lancer la/ })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Reprendre la partie' })).toBeNull();
    expect(screen.getByRole('heading', { level: 1 })).toHaveFocus();
  });

  it('never counts down from more than the ten seconds of the server, even on a late clock', async () => {
    await openLobby({ ...together, game: { ...together.game, completedAt: inMs(60_000) } });
    expect(screen.getByText(/dans (10|9) s/)).toBeInTheDocument();
  });

  it('no longer counts down for a shared game once it has been without a host', async () => {
    const { send } = await openLobby({ ...together, ownerSessionId: 'lea' });
    expect(screen.getByText(/dans \d+ s/)).toBeInTheDocument();
    send(taken(null), taken('lea'));
    send(taken(null));
    send(taken('lea'));
    expect(screen.queryByText(/dans \d+ s/)).toBeNull();
    expect(screen.getByText('Lea va lancer la partie')).toBeInTheDocument();
  });

  it.each([['a race', racing(iWon, 'COMPLETED')], ['a shared game', together]])('is not offered to a guest who is still its host: %s', async (_what, lobby) => {
    await openLobby({ ...lobby, ownerless: true });
    expect(screen.queryByRole('button', { name: 'Reprendre la partie' })).toBeNull();
    expect(screen.getByRole('button', { name: /^Rejouer/ })).toBeInTheDocument();
  });

  it('names who took it over from another device than the one that holds their seat', async () => {
    const account = { ...player('u-bob', 'Bob', 1), sessionId: 's-tablet' };
    const byBob = [{ type: 'ownershipChanged', lobbyId: '7gQ2xK9p', newOwnerSessionId: 's-phone', newOwnerUserId: 'u-bob' }] as unknown as GameEvent[];
    const orphan = { ownerSessionId: 'gone', ownerless: true, players: [waiting.players[0]!, account] };
    const { send, unmount } = await openLobby({ ...waiting, ...orphan });
    send(...byBob);
    expect(screen.getByRole('heading', { level: 2, name: 'Bob va lancer la course' })).toBeInTheDocument();
    expect(screen.getByText('Hôte')).toBeInTheDocument();
    unmount();
    const result = await openLobby({ ...together, ...orphan });
    result.send(...byBob);
    expect(screen.getByText('Bob va lancer la partie')).toBeInTheDocument();
    expect(screen.getByText('Hôte')).toBeInTheDocument();
  });

  it('tells the others who took it over', async () => {
    const { send } = await openLobby({ ...waiting, ownerSessionId: 'lea', ownerless: true });
    send(taken('lea'));
    expect(screen.getByRole('heading', { level: 2, name: 'Lea va lancer la course' })).toBeInTheDocument();
  });

  it('gives who has not finished their grid back first', async () => {
    const { send } = await openLobby({ ...racing(under), ownerSessionId: 'lea' });
    send(raceState(theyWon), taken(null));
    fireEvent.click(screen.getByRole('button', { name: 'Voir le résultat' }));
    expect(names()).toEqual(['Finir ma grille', 'Reprendre la partie', 'Abandonner la course', 'Retour à l’accueil']);
  });
});

it('does not offer the next race to a host whose friends left during the grid, once at its result', async () => {
  const { send } = await openLobby(racing(race(under.standings[0]!, theyWon.standings[1]!)));
  send({ type: 'connectionLost', sessionId: 'lea' } as unknown as GameEvent);
  send(raceState(race(iWon.standings[0]!, standing('lea', 'Lea', 1, 100, 2))));
  expect(screen.getAllByText('En attente d’un autre joueur').length).toBeGreaterThan(0);
  expect(screen.queryByRole('button', { name: 'Rejouer la course' })).toBeNull();
  send({ type: 'presenceUpdated', sessionId: 'lea', row: null, column: null, direction: null } as unknown as GameEvent);
  expect(screen.getByRole('button', { name: 'Rejouer la course' })).toBeInTheDocument();
});

describe('going home from the result of a race', () => {
  const finished = race(iWon.standings[0]!, standing('lea', 'Lea', 1, 100, 2));
  const byGuest = { ownerSessionId: 'lea' };

  it.each([
    ['keeps the seat of the host', racing(finished, 'COMPLETED'), 0],
    ['keeps the seat of a guest who may play the next one', { ...racing(finished, 'COMPLETED'), ...byGuest }, 0],
    ['keeps the seat of who gave up, while there is a host', { ...racing(without(under)), ...byGuest }, 0],
    ['keeps the seat of a guest who is still its host', { ...racing(finished, 'COMPLETED'), ownerless: true }, 0],
    ['gives back the seat of a finished race without a host', { ...racing(finished, 'COMPLETED'), ...byGuest, ownerless: true }, 1],
    ['is the way home of a shared game, which gives the seat back', { ...racing(under, 'COMPLETED'), mode: 'TOGETHER', game: { ...racing(under).game, race: undefined, completedAt: inMs(0) } }, 1],
  ])('%s', async (_what, lobby, left) => {
    await openLobby(lobby);
    fireEvent.click(screen.getByRole('button', { name: 'Retour à l’accueil' }));
    await wait(50);
    expect(sent.filter(([to]) => to === 'leaveLobby')).toHaveLength(left);
    expect(sent.filter(([to]) => to === 'disconnect')).toHaveLength(1);
  });

  it('keeps a grid to finish, even without a host', async () => {
    await openLobby({ ...racing(theyWon, 'COMPLETED'), ...byGuest, ownerless: true });
    fireEvent.click(screen.getByRole('button', { name: 'Voir le résultat' }));
    fireEvent.click(screen.getByRole('button', { name: 'Retour à l’accueil' }));
    await wait(50);
    expect(sent.filter(([to]) => to === 'leaveLobby')).toHaveLength(0);
  });
});

describe('the ways out of a race', () => {
  const sentAs = (name: string) => sent.filter(([to]) => to === name);
  const asGuest = (now: ReturnType<typeof race>, state?: string) => ({ ...racing(now, state), ownerSessionId: 'lea' });
  async function openMenu() {
    fireEvent.click(screen.getByRole('button', { name: 'Options de la grille' }));
    await wait(50);
    return within(screen.getByRole('dialog', { name: 'Options de la grille' })).getAllByRole('listitem').map((row) => row.textContent).filter((text) => text !== 'Comment on joue' && text !== 'Inviter');
  }
  async function choose(name: RegExp) {
    await openMenu();
    fireEvent.click(screen.getByRole('button', { name }));
    await wait(300);
    return screen.getByRole('alertdialog');
  }

  it.each([
    ['the host', racing(under), ['Retirer un joueur', 'Passer à la course suivantePour tout le monde', 'Revenir au salonPour tout le monde', 'Abandonner la courseLes autres continuent']],
    ['the host once won', racing(theyWon, 'COMPLETED'), ['Retirer un joueur', 'Abandonner la course']],
    ['the host with nobody else there', racing(race(under.standings[0]!, { ...under.standings[1]!, playing: false })), ['Retirer un joueur', 'Revenir au salonPour tout le monde', 'Abandonner la course']],
    ['a guest', asGuest(under), ['Abandonner la courseLes autres continuent']],
    ['a shared game', { ...racing(under), mode: 'TOGETHER', game: { ...racing(under).game, race: undefined } }, ['Retirer un joueur']],
  ])('are, in the menu, those of %s', async (_who, lobby, rows) => {
    await openLobby(lobby);
    expect(await openMenu()).toEqual(rows);
  });

  it('leave out the next race while who gave up is away', async () => {
    const { send } = await openLobby(racing(race(under.standings[0]!, { ...under.standings[1]!, playing: false, gaveUp: true })));
    const skip = () => screen.queryByRole('button', { name: /^Passer à la course suivante/ });
    await openMenu();
    expect(skip()).toBeInTheDocument();
    send({ type: 'connectionLost', sessionId: 'lea' } as unknown as GameEvent);
    expect(skip()).toBeNull();
    send({ type: 'presenceUpdated', sessionId: 'lea', row: null, column: null, direction: null } as unknown as GameEvent);
    expect(skip()).toBeInTheDocument();
  });

  it('are the host’s at once for whoever takes the race over', async () => {
    const { send } = await openLobby({ ...asGuest(under), ownerless: true });
    const skip = () => screen.queryByRole('button', { name: /^Passer à la course suivante/ });
    await openMenu();
    expect(skip()).toBeNull();
    send({ type: 'ownershipChanged', lobbyId: '7gQ2xK9p', newOwnerSessionId: 'me', newOwnerUserId: 'me' } as unknown as GameEvent);
    expect(skip()).toBeInTheDocument();
  });

  it('wait for the connection', async () => {
    await openLobby(racing(under));
    connection('disconnected');
    await openMenu();
    const rows = screen.getAllByRole('button', { name: /hors ligne$/ });
    expect(rows).toHaveLength(3);
    rows.forEach((row) => expect(row).toBeDisabled());
  });

  it('gives up after a question, and is shown no word of the grid', async () => {
    const { send, container } = await openLobby(racing(under));
    type('a');
    const question = await choose(/^Abandonner la course/);
    expect(sentAs('giveUp')).toEqual([]);
    fireEvent.click(within(question).getByRole('button', { name: 'Abandonner' }));
    expect(sentAs('giveUp')).toEqual([['giveUp', 'p1']]);
    await wait(500);
    expect(cells()[0]).toHaveValue('A');
    send(raceState(without(under)));
    expect(screen.getByRole('heading', { level: 1, name: 'Tu as abandonné' })).toBeInTheDocument();
    expect([...container.querySelectorAll('[data-picture] [data-cell]')].map((cell) => cell.textContent).join('')).toBe('');
    expect(container.querySelectorAll('[data-picture] [data-cell]').length).toBeGreaterThan(0);
  });

  it('gives the cell back to who keeps playing', async () => {
    await openLobby(racing(under));
    type('a');
    const question = await choose(/^Abandonner la course/);
    fireEvent.click(within(question).getByRole('button', { name: 'Continuer ma grille' }));
    await wait(500);
    expect(screen.queryByRole('alertdialog')).toBeNull();
    expect(cells()[1]).toHaveFocus();
    expect(sentAs('giveUp')).toEqual([]);
  });

  it.each([[/^Passer à la course suivante/, 'Passer à la suivante', 'rematch'], [/^Revenir au salon/, 'Revenir au salon', 'returnToSalon']])('ask the host before %s', async (row, yes, frame) => {
    await openLobby(racing(under));
    const question = await choose(row);
    expect(sentAs(frame)).toEqual([]);
    fireEvent.click(within(question).getByRole('button', { name: yes }));
    expect(sentAs(frame)).toEqual([[frame, 'p1']]);
  });

  it('drop the host’s question once the race is won, and with the grid it was about', async () => {
    const { send } = await openLobby(racing(under));
    await choose(/^Passer à la course suivante/);
    send(raceState(theyWon));
    await wait(500);
    expect(screen.queryByRole('alertdialog')).toBeNull();
    await choose(/^Abandonner la course/);
    send({ ...started, puzzle: { ...puzzle, id: 'p2' }, startedAt: new Date(Date.now() + 3000).toISOString() } as unknown as GameEvent, raceState(under));
    await wait(3500);
    expect(screen.queryByRole('alertdialog')).toBeNull();
  });

  it('are told to the others once', async () => {
    const lea = { ...under.standings[1]!, playing: false, gaveUp: true };
    const { send, unmount } = await openLobby(racing(under));
    send(raceState(race(under.standings[0]!, lea)));
    expect(screen.getByText('Lea a abandonné')).toBeInTheDocument();
    await wait(3000);
    send(raceState(race({ ...under.standings[0]!, percent: 10 }, lea)));
    expect(screen.queryByText('Lea a abandonné')).toBeNull();
    unmount();
    await openLobby(racing(race(under.standings[0]!, lea)));
    expect(screen.queryByText('Lea a abandonné')).toBeNull();
  });
});

describe('a seat the server refuses', () => {
  const error = (type: string) => ({ type: 'error', errorType: `https://bliss.example/errors/${type}`, title: 'Refus' }) as unknown as GameEvent;

  it.each([
    ['lobby-full', 'to a newcomer', { ...waiting, players: [waiting.players[1]!], ownerSessionId: 'lea' }, 'La partie est complète'],
    ['lobby-full', 'to who had one', waiting, 'Tu n’es plus dans cette partie'],
    ['wrong-code', 'to who had one', waiting, 'Tu n’es plus dans cette partie'],
  ])('%s, %s: the page that says so takes the focus', async (type, _whom, lobby, title) => {
    const { send } = await openLobby(lobby);
    send(error(type));
    expect(screen.getByRole('heading', { level: 1, name: title })).toHaveFocus();
  });

  it('gone on both sides of the return: says so without a reason, and takes the focus', async () => {
    const { send } = await openLobby(racing(under));
    const gone = { type: 'seatGone' } as GameEvent;
    send(gone, error('wrong-code'));
    drop();
    expect(cells()).toHaveLength(3);
    send(error('wrong-code'));
    expect(screen.getByRole('heading', { level: 1, name: 'Tu n’es plus dans cette partie' })).toHaveFocus();
    expect(screen.getByRole('button', { name: 'Accueil' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'J’ai un code' })).toBeInTheDocument();
  });
});

describe('a player the host removes', () => {
  it.each([
    ['waiting_room', waiting],
    ['race', racing(under)],
    ['group', { ...racing(under), mode: 'TOGETHER' }],
  ])('is counted by where it happens alone: %s', async (where, lobby) => {
    await openLobby(lobby);
    if (where !== 'waiting_room') {
      fireEvent.click(screen.getByRole('button', { name: 'Options de la grille' }));
      await wait(50);
      fireEvent.click(screen.getByRole('button', { name: 'Retirer un joueur' }));
      await wait(500);
    }
    fireEvent.click(screen.getByRole('button', { name: 'Retirer Lea' }));
    await wait(500);
    fireEvent.click(screen.getByRole('button', { name: 'Je retire Lea' }));
    expect(sent).toContainEqual(['removePlayer', 'lea']);
    expect(properties[tracked.indexOf('player_removed:v1')]).toBe(`where=${where}`);
  });
});

describe('looking at the finished grid again', () => {
  const pressed = (name: string) => fireEvent.click(screen.getByRole('button', { name }));
  const entries = ['O', 'U', 'I'].map((of, i) => ({ row: 0, column: i + 1, letter: of, sessionId: 'lea', writtenAt: inMs(0) }));
  const lockedPositions = entries.map(({ row, column }) => ({ row, column, lockedBy: 'lea' }));
  const solved = { entries, lockedPositions, completedAt: inMs(0) };
  const shared = { ...racing(under, 'COMPLETED'), mode: 'TOGETHER', game: { ...racing(under).game, ...solved, race: undefined } };
  const raced = { ...racing(iWon, 'COMPLETED'), game: { ...racing(iWon).game, ...solved } };
  const other = { ...puzzle, id: 'p2', cells: [{ ...puzzle.cells[0], clues: [{ text: 'Suivante', arrow: 'right' }] }, ...puzzle.cells.slice(1)] };
  const next = { ...started, puzzle: other, startedAt: inMs(3000) } as unknown as GameEvent;
  const shows = (clue: string) => expect(screen.queryAllByText(clue).length).toBeGreaterThan(0);

  it.each([['together', shared, 'var(--colors-ws-seat1)', '01:00'], ['in a race', raced, '', '02:00']])('shows all of it as it was left, and sends nothing: %s', async (_how, lobby, tint, time) => {
    const { container, send } = await openLobby(lobby);
    pressed('Revoir la grille');
    sent = [];
    expect(cells().map(({ value }) => value)).toEqual(['O', 'U', 'I']);
    expect(cells()[0]!.parentElement!.style.getPropertyValue('--player-color')).toBe(tint);
    shows('Affirmation');
    expect(screen.getByRole('timer', { name: `Temps ${time}` })).toBeInTheDocument();
    await wait(2000);
    expect(screen.getByRole('timer', { name: `Temps ${time}` })).toBeInTheDocument();
    fireEvent.pointerDown(cells()[1]!);
    act(() => cells()[1]!.focus());
    type('x');
    send({ type: 'presenceUpdated', sessionId: 'lea', row: 0, column: 2, direction: 'across', updatedAt: inMs(0) } as unknown as GameEvent);
    expect(cells().map(({ value }) => value)).toEqual(['O', 'U', 'I']);
    expect(container.querySelectorAll('[data-cursor]')).toHaveLength(0);
    expect(screen.queryByRole('img', { name: /en ligne/ })).toBeNull();
    expect(sent).toEqual([]);
    pressed('Retour');
    expect(cells()).toHaveLength(0);
    expect(screen.getByRole('button', { name: 'Revoir la grille' })).toHaveFocus();
  });

  it('keeps it on screen when the next game starts, until the player joins it', async () => {
    const { send } = await openLobby(shared);
    pressed('Revoir la grille');
    await wait(500);
    expect(screen.queryByText('La partie suivante a commencé')).toBeNull();
    send(next);
    await wait(500);
    expect(cells().map(({ value }) => value)).toEqual(['O', 'U', 'I']);
    expect(screen.getByText('La partie suivante a commencé')).toHaveAttribute('role', 'status');
    send({ type: 'wordLocked', positions: [1, 2, 3].map((column) => ({ row: 0, column })), lockedBy: 'lea' } as unknown as GameEvent);
    await wait(2000);
    expect(spoken()).toBe('');
    pressed('La rejoindre');
    shows('Suivante');
    expect(cells()[0]).toHaveValue('');
    expect(wins).toBe(0);
  });

  it('keeps it on screen through the start of the next race, which the way back leads to as well', async () => {
    const { send } = await openLobby(raced);
    pressed('Revoir la grille');
    send(next, raceState(under));
    await wait(100);
    expect(screen.getByText('La course suivante est lancée')).toBeInTheDocument();
    expect(spoken() + spoken('assertive')).toBe('');
    pressed('Retour');
    expect(screen.getByText('3')).toBeInTheDocument();
    await wait(3100);
    shows('Suivante');
  });

  it('keeps it on screen when the others are back in the room', async () => {
    const { send } = await openLobby(shared);
    pressed('Revoir la grille');
    send({ type: 'lobbyState', ...waiting, mode: 'TOGETHER' } as unknown as GameEvent);
    expect(cells()).toHaveLength(3);
    expect(screen.getByText('Retour au salon')).toBeInTheDocument();
    pressed('Y aller');
    expect(cells()).toHaveLength(0);
    shows('Lancer la partie');
  });

  it('gives way to the end of the lobby', async () => {
    const { send } = await openLobby(shared);
    pressed('Revoir la grille');
    send({ type: 'error', errorType: 'https://bliss.example/errors/protocol', status: 404, title: '', detail: '' } as unknown as GameEvent);
    expect(cells()).toHaveLength(0);
  });

  it('shows a cut of the connection over it, as the results do', async () => {
    const { send } = await openLobby(shared);
    pressed('Revoir la grille');
    send(next);
    connection('reconnecting');
    await wait(5100);
    expect(screen.getByTestId('toast')).toHaveTextContent('Connexion perdue');
  });
});
