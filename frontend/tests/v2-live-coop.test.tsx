import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { forgetAnimations, recordAnimations } from './fixtures/animations';
import { createMemoryHistory, createRootRoute, createRouter, RouterContextProvider } from '@tanstack/react-router';
import { describe, expect, it, vi } from 'vitest';
import type { GameEvent, Unsubscribe } from '@/application/game';
import type { Instant, Player, PlayerId, Pseudonym, SessionId } from '@/domain/game';
import type { Puzzle } from '@/domain';
import { sessionStorageGridPlace } from '@/infrastructure/session/sessionStorageGridPlace';
import { AnnouncerProvider } from '@/ui/components/a11y/Announcer';
import { LiveCoopScreen, type LiveCoopScreenProps } from '@/ui/v2/multiplayer/LiveCoopScreen';
import { CoopPresenceLayer } from '@/ui/v2/multiplayer/CoopPresenceLayer';
import { expectAxeClean } from '@/test/a11y';

const selfId = '0190e3a4-7a2c-7c9e-8f1a-9b2d3e4f5a6b' as SessionId;
const peerId = '0190e3a4-7a2c-7c9e-8f1a-9b2d3e4f5a6c' as SessionId;
// Anon: playerId equals sessionId (ADR-0066 (e)); score/tint tally by playerId.
const selfPlayerId = selfId as unknown as PlayerId;
const peerPlayerId = peerId as unknown as PlayerId;

// 1×3 puzzle: a right-arrow definition at (0,0); the across word spans (0,1)..(0,2), entries server-blank.
const puzzle: Puzzle = {
  id: '0190e3a4-7a2c-7c9e-8f1a-9b2d3e4f5a60',
  title: 'Test',
  language: 'fr',
  width: 3,
  height: 1,
  hintsAllowed: 0,
  hintsRemaining: 0,
  cells: [
    { kind: 'definition', position: { row: 0, col: 0 }, clues: [{ text: 'Affirmation', arrow: 'right' }] },
    { kind: 'letter', position: { row: 0, col: 1 }, entry: '' },
    { kind: 'letter', position: { row: 0, col: 2 }, entry: '' },
  ],
};

const players: ReadonlyArray<Player> = [
  { playerId: selfPlayerId, sessionId: selfId, pseudonym: 'Moi' as Pseudonym, joinedAt: '2026-06-27T15:30:00Z' as Instant },
  { playerId: peerPlayerId, sessionId: peerId, pseudonym: 'Amie' as Pseudonym, joinedAt: '2026-06-27T15:30:01Z' as Instant },
];
const playersBySessionId = new Map(players.map((p) => [p.sessionId, p] as const));

// Hand-driven subscribe registrar: tests push frames via the returned dispatch.
function makeStream() {
  const handlers = new Set<(e: GameEvent) => void>();
  const subscribe = (handler: (e: GameEvent) => void): Unsubscribe => {
    handlers.add(handler);
    return () => handlers.delete(handler);
  };
  const dispatch = (event: GameEvent) => {
    act(() => {
      for (const h of [...handlers]) h(event);
    });
  };
  return { subscribe, dispatch };
}

function renderScreen(overrides: Partial<LiveCoopScreenProps> = {}) {
  const cellStream = makeStream();
  const presenceStream = makeStream();
  const props: LiveCoopScreenProps = {
    puzzle,
    startedAt: '2026-06-27T15:30:00Z',
    isCompleted: false,
    sessionId: selfId,
    currentPlayerId: selfPlayerId,
    players,
    playersBySessionId,
    initialEntries: [],
    lockedPositions: [],
    onCellChange: vi.fn(),
    onLocalFocusChange: vi.fn(),
    subscribeToRemoteCellUpdates: cellStream.subscribe,
    subscribeToRemotePresence: presenceStream.subscribe,
    onLeave: vi.fn(),
    ...overrides,
  };
  const router = createRouter({ routeTree: createRootRoute(), history: createMemoryHistory() });
  const at = (next: Partial<LiveCoopScreenProps>) => (
    <RouterContextProvider router={router}>
      <AnnouncerProvider>
        <LiveCoopScreen {...props} {...next} />
      </AnnouncerProvider>
    </RouterContextProvider>
  );
  const utils = render(at({}));
  const rerenderScreen = (next: Partial<LiveCoopScreenProps>) => utils.rerender(at(next));
  return { props, cellStream, presenceStream, rerenderScreen, ...utils };
}

function cellWrap(row: number, col: number): HTMLElement {
  const input = letterInput(row, col);
  const wrap = input.parentElement;
  if (!wrap) throw new Error(`no cell wrapper at ${row},${col}`);
  return wrap;
}

function letterInput(row: number, col: number): HTMLInputElement {
  const el = document.querySelector<HTMLInputElement>(
    `input[data-cell-kind="letter"][data-row="${row}"][data-col="${col}"]`,
  );
  if (!el) throw new Error(`no input at ${row},${col}`);
  return el;
}

describe('a shared grid, when the page is loaded again', () => {
  const view = { scale: 1, x: 4, y: 6, whole: false, single: false, chosen: false, width: 390, height: 500, cell: 56, stride: 58, dpr: 1, pageTop: 0, pageHeight: 0 };
  const round = `${puzzle.id} 2026-06-27T15:30:00Z`;
  const keep = () => sessionStorageGridPlace.keep(round, { position: { row: 0, col: 2 }, direction: 'across', view });
  const props = { gridPlaces: sessionStorageGridPlace };

  it('opens on the cell that was in hand, the letters of the others in place', () => {
    keep();
    renderScreen({ ...props, initialEntries: [{ position: { row: 0, column: 1 }, letter: 'O' }] as never });
    expect(letterInput(0, 2)).toHaveFocus();
  });

  it('opens as before in the next round, on the same grid too', () => {
    keep();
    renderScreen({ ...props, startedAt: '2026-06-27T16:00:00Z' });
    expect(letterInput(0, 1)).toHaveFocus();
  });

  it('keeps nothing of a finished game, nor of a game that was left', () => {
    keep();
    const { unmount } = renderScreen({ ...props, isCompleted: true });
    expect(letterInput(0, 2)).not.toHaveFocus();
    window.dispatchEvent(new Event('pagehide'));
    expect(sessionStorageGridPlace.read(round)).toBeNull();
    keep();
    unmount();
    expect(sessionStorageGridPlace.read(round)).toBeNull();
  });
});

describe('v2 LiveCoopScreen', () => {
  it('renders the board, the timer and the roster', () => {
    renderScreen();
    // The clue rail is mounted from init (before any cell is focused) so the board fit reserves its height and never shifts when it appears; it shows the first clue.
    const rail = screen.getByRole('group', { name: 'Définition' });
    expect(within(rail).getByText('Affirmation')).toBeTruthy();
    expect(screen.getByRole('timer')).toBeTruthy();
    expect(letterInput(0, 1)).toBeTruthy();
    const roster = screen.getByRole('list', { name: 'Joueurs' });
    expect(within(roster).getByText('Toi')).toBeTruthy();
    expect(within(roster).getByText('Amie')).toBeTruthy();
  });

  it('pulses the word-validated cue when cells lock, sized to the newly-locked count', () => {
    const soundPlayer = { playWordValidated: vi.fn(), playVerifySweep: vi.fn(), playPuzzleSolved: vi.fn() };
    const { rerenderScreen } = renderScreen({ soundPlayer });
    expect(soundPlayer.playWordValidated).not.toHaveBeenCalled();
    act(() => {
      rerenderScreen({
        lockedPositions: [
          { row: 0, column: 1, lockedBy: selfPlayerId },
          { row: 0, column: 2, lockedBy: selfPlayerId },
        ],
      });
    });
    expect(soundPlayer.playWordValidated).toHaveBeenCalledWith(2);
    expect(soundPlayer.playPuzzleSolved).not.toHaveBeenCalled();
  });

  it('names the other players and keeps an invitation in the menu while a seat is free', async () => {
    const onInvite = vi.fn();
    const { rerenderScreen } = renderScreen({ onInvite });
    expect(screen.getByRole('heading', { level: 1, name: 'Avec Amie' })).toBeTruthy();
    const openMenu = () => fireEvent.click(screen.getByRole('button', { name: 'Options de la grille' }));
    openMenu();
    fireEvent.click(await screen.findByRole('button', { name: 'Inviter' }));
    expect(onInvite).toHaveBeenCalledOnce();
    act(() => rerenderScreen({ onInvite: undefined }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    openMenu();
    expect(await screen.findByRole('link', { name: 'Comment on joue' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Inviter' })).toBeNull();
  });

  it('lets the host remove a player from the menu, and says that their words stay', async () => {
    const onRemovePlayer = vi.fn();
    const { rerenderScreen } = renderScreen({ onRemovePlayer, lockedPositions: [{ row: 0, column: 1, lockedBy: peerPlayerId }] });
    const ask = async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Options de la grille' }));
      fireEvent.click(await screen.findByRole('button', { name: 'Retirer un joueur' }));
      const list = await screen.findByRole('dialog', { name: 'Joueurs, 2 sur 8' });
      expect(within(list).getAllByRole('button').map((b) => b.getAttribute('aria-label'))).toEqual(['Retirer Amie']);
      fireEvent.click(within(list).getByRole('button'));
      return screen.findByRole('alertdialog', { name: 'Retirer Amie ?' });
    };
    expect(await ask()).toHaveAccessibleDescription('Le code change : les liens déjà envoyés ne marcheront plus. Les mots trouvés restent.');
    fireEvent.click(screen.getByRole('button', { name: 'Je retire Amie' }));
    expect(onRemovePlayer).toHaveBeenCalledExactlyOnceWith(peerPlayerId);
    await waitFor(() => expect(screen.queryByRole('alertdialog')).toBeNull());

    act(() => rerenderScreen({ onRemovePlayer, lockedPositions: [] }));
    expect(await ask()).toHaveAccessibleDescription('Le code change : les liens déjà envoyés ne marcheront plus.');
    act(() => rerenderScreen({ onRemovePlayer, players: players.slice(0, 1) }));
    await waitFor(() => expect(screen.queryByRole('alertdialog')).toBeNull());
    fireEvent.click(screen.getByRole('button', { name: 'Options de la grille' }));
    await screen.findByRole('link', { name: 'Comment on joue' });
    expect(screen.queryByRole('button', { name: 'Retirer un joueur' })).toBeNull();
  });

  it('closes the players and the question for good when the host loses the role', async () => {
    const onRemovePlayer = vi.fn();
    const { rerenderScreen } = renderScreen({ onRemovePlayer });
    const loseAndRegain = async () => {
      act(() => rerenderScreen({ onRemovePlayer: undefined }));
      await waitFor(() => expect(document.querySelector('[role=dialog], [role=alertdialog]')).toBeNull());
      act(() => rerenderScreen({ onRemovePlayer }));
      await act(async () => { await new Promise((resolve) => setTimeout(resolve, 50)); });
      expect(document.querySelector('[role=dialog], [role=alertdialog]')).toBeNull();
      expect(document.querySelector('[aria-hidden=true] input, [inert] input')).toBeNull();
    };
    const openList = async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Options de la grille' }));
      fireEvent.click(await screen.findByRole('button', { name: 'Retirer un joueur' }));
      return screen.findByRole('dialog', { name: 'Joueurs, 2 sur 8' });
    };
    await openList();
    await loseAndRegain();
    fireEvent.click(within(await openList()).getByRole('button', { name: 'Retirer Amie' }));
    await screen.findByRole('alertdialog');
    await loseAndRegain();
  });

  it('says who found the word on show, once all of it is found', () => {
    const lock = (column: number, lockedBy = peerPlayerId) => ({ row: 0, column, lockedBy });
    const { rerenderScreen } = renderScreen({ lockedPositions: [lock(1)] });
    expect(screen.queryByText(/^Trouvé par/)).toBeNull();
    act(() => rerenderScreen({ lockedPositions: [lock(1), lock(2)] }));
    expect(within(screen.getByRole('group', { name: 'Définition' })).getByText('Trouvé par Amie')).toBeInTheDocument();
    act(() => rerenderScreen({ lockedPositions: [lock(1, selfPlayerId), lock(2)] }));
    expect(screen.getByText('Trouvé par Amie et toi')).toBeInTheDocument();
  });

  it('counts the found letters as progress', () => {
    renderScreen({ lockedPositions: [{ row: 0, column: 1, lockedBy: peerPlayerId }] });
    expect(screen.getByRole('progressbar', { name: 'Avancement' }).getAttribute('aria-valuenow')).toBe('50');
  });

  it('broadcasts a local edit via onCellChange', () => {
    const { props } = renderScreen();
    const input = letterInput(0, 1);
    act(() => {
      input.focus();
    });
    act(() => {
      fireEvent.keyDown(input, { key: 'O' });
    });
    expect(props.onCellChange).toHaveBeenCalledWith(0, 1, 'O');
  });

  it('applies a remote cellUpdated to the uncontrolled input without re-broadcasting', () => {
    const { props, cellStream } = renderScreen();
    cellStream.dispatch({
      type: 'cellUpdated',
      sessionId: peerId,
      row: 0,
      column: 2,
      letter: 'U',
      writtenAt: '2026-06-27T15:31:00Z',
    } as GameEvent);
    expect(letterInput(0, 2).value).toBe('U');
    expect(props.onCellChange).not.toHaveBeenCalled();
  });

  it('listens once for the letters of the others, however many come', () => {
    const cellStream = makeStream();
    const subscribe = vi.fn(cellStream.subscribe);
    renderScreen({ subscribeToRemoteCellUpdates: subscribe });
    const before = subscribe.mock.calls.length;
    for (const letter of ['A', 'B']) act(() => cellStream.dispatch({ type: 'cellUpdated', sessionId: peerId, row: 0, column: 2, letter } as GameEvent));
    expect(letterInput(0, 2)).toHaveValue('B');
    expect(subscribe).toHaveBeenCalledTimes(before);
  });

  it('lets the letter of another player fade in, and not the echo of ours', () => {
    const played = recordAnimations();
    try {
      const { cellStream } = renderScreen();
      const send = (sessionId: SessionId, letter: string | null) => act(() => cellStream.dispatch({ type: 'cellUpdated', sessionId, row: 0, column: 2, letter } as GameEvent));
      send(selfId, 'A');
      expect(played).toEqual([]);
      send(peerId, 'U');
      expect(played.map(({ element, frames }) => [element, frames.map((f) => f.opacity)])).toEqual([[letterInput(0, 2), [0, 1]]]);
      send(peerId, 'U');
      send(peerId, null);
      expect(played).toHaveLength(1);
    } finally {
      forgetAnimations();
    }
  });

  it('lights every letter cell and hides the keyboard when completed', () => {
    renderScreen({ isCompleted: true, frozenAtMs: 90_000 });
    expect(letterInput(0, 1).readOnly).toBe(true);
    expect(letterInput(0, 2).readOnly).toBe(true);
    // No on-screen keyboard once the grid is solved.
    expect(screen.queryByRole('button', { name: 'Effacer' })).toBeNull();
  });

  it('says that the grid is solved when it gets solved, not when it is opened again', async () => {
    const region = () => document.querySelector('[aria-live="polite"]')?.textContent;
    const { rerenderScreen, unmount } = renderScreen();
    rerenderScreen({ isCompleted: true, frozenAtMs: 90_000 });
    await waitFor(() => expect(region()).toBe('Grille résolue !'));
    unmount();
    renderScreen({ isCompleted: true, frozenAtMs: 90_000 });
    await act(() => new Promise((done) => setTimeout(done, 50)));
    expect(region()).not.toContain('résolue');
  });

  it('marks a server-locked cell as solved', () => {
    renderScreen({ lockedPositions: [{ row: 0, column: 1, lockedBy: peerPlayerId }] });
    expect(letterInput(0, 1).readOnly).toBe(true);
    expect(letterInput(0, 2).readOnly).toBe(false);
  });

  it('tints an owned solved cell with the finder colour and leaves no-owner cells untinted (ADR-0086)', () => {
    renderScreen({ lockedPositions: [{ row: 0, column: 1, lockedBy: peerPlayerId }] });
    // The finder's --player-color is wired onto the owned solved cell's wrapper.
    expect(cellWrap(0, 1).style.getPropertyValue('--player-color')).toBe('var(--colors-ws-seat1)');
    expect(cellWrap(0, 1).querySelector('[data-cell-state="solved"]')).toBeTruthy();
    // An unlocked cell carries no owner tint.
    expect(cellWrap(0, 2).style.getPropertyValue('--player-color')).toBe('');
  });

  it('leaves COMPLETED-lit cells untinted when nobody is recorded as finder (ADR-0086)', () => {
    renderScreen({ isCompleted: true, frozenAtMs: 90_000, lockedPositions: [] });
    // Solo / no-owner: every cell is solved but none tinted.
    expect(cellWrap(0, 1).style.getPropertyValue('--player-color')).toBe('');
    expect(cellWrap(0, 2).style.getPropertyValue('--player-color')).toBe('');
  });

  it('shows a word as it locks, but not the ones already locked on arrival', () => {
    const played = recordAnimations();
    try {
      const first = { row: 0, column: 1, lockedBy: peerPlayerId };
      const { rerenderScreen } = renderScreen({ lockedPositions: [first] });
      expect(played).toEqual([]);
      act(() => rerenderScreen({ lockedPositions: [first, { row: 0, column: 2, lockedBy: peerPlayerId }] }));
      const onGrid = played.filter(({ element }) => !element.closest('li'));
      expect(onGrid.length).toBeGreaterThan(0);
      expect(onGrid.every(({ element }) => cellWrap(0, 2).contains(element))).toBe(true);
    } finally {
      forgetAnimations();
    }
  });

  it('vibrates for the words of the player, not for those of the others', () => {
    const vibration = { load: () => 'keys' as const, set: vi.fn(), buzz: vi.fn() };
    const { rerenderScreen, cellStream } = renderScreen({ vibration });
    const theirs = { row: 0, column: 1, lockedBy: peerPlayerId };
    act(() => cellStream.dispatch({ type: 'cellUpdated', sessionId: peerId, row: 0, column: 1, letter: 'L' } as GameEvent));
    act(() => rerenderScreen({ lockedPositions: [theirs] }));
    expect(vibration.buzz).not.toHaveBeenCalled();
    act(() => letterInput(0, 2).focus());
    fireEvent.keyDown(letterInput(0, 2), { key: 'E' });
    act(() => rerenderScreen({ lockedPositions: [theirs, { row: 0, column: 2, lockedBy: selfPlayerId }] }));
    expect(vibration.buzz.mock.calls).toEqual([['key'], ['word']]);
  });

  describe('a word just completed', () => {
    const cellsOf = (r: number) => [1, 2].map((column) => ({ row: r, column }));
    const twoWords: Puzzle = {
      ...puzzle,
      height: 2,
      cells: [0, 1].flatMap((r) => puzzle.cells.map((c) => ({ ...c, position: { row: r, col: c.position.col } }))),
    };
    const start = () => {
      const view = renderScreen({ puzzle: twoWords });
      act(() => letterInput(0, 1).focus());
      return view;
    };
    const press = (letters: string) => [...letters].forEach((k) => fireEvent.keyDown(document.activeElement!, { key: k }));
    const word = (r: number) => cellsOf(r).map((c) => letterInput(r, c.column).value).join('');
    const reject = (positions: ReadonlyArray<{ row: number; column: number }>) =>
      ({ type: 'wordRejected', positions, rejectedAt: '2026-06-27T15:31:00Z' }) as unknown as GameEvent;

    const lock = (letters: ReadonlyArray<{ row: number; column: number }>, lockedBy = selfPlayerId) =>
      ({ puzzle: twoWords, lockedPositions: letters.map((c) => ({ ...c, lockedBy })) });
    const echo = (row: number, column: number, letter: string) => ({ type: 'cellUpdated', sessionId: selfId, row, column, letter }) as GameEvent;

    it.each([['the player', selfPlayerId], ['another player', peerPlayerId]])('keeps the cursor once %s has found it, and takes no more letters', (_, finder) => {
      vi.useFakeTimers();
      try {
        const { rerenderScreen, props } = start();
        press('AB');
        act(() => rerenderScreen(lock(cellsOf(0), finder)));
        act(() => { vi.advanceTimersByTime(5000); });
        expect(letterInput(0, 2)).toHaveFocus();
        press('CD');
        fireEvent.keyDown(document.activeElement!, { key: 'Backspace' });
        expect([word(0), word(1)]).toEqual(['AB', '']);
        expect(letterInput(0, 2)).toHaveFocus();
        expect(props.onCellChange).toHaveBeenCalledTimes(2);
      } finally {
        vi.useRealTimers();
      }
    });

    it.each(['Tab', 'Définition suivante'])('leaves the player to go on by « %s », over the words already found', (way) => {
      const { rerenderScreen } = start();
      const go = () => (way === 'Tab' ? fireEvent.keyDown(document.activeElement!, { key: way }) : fireEvent.click(screen.getByRole('button', { name: way })));
      act(() => rerenderScreen(lock(cellsOf(0))));
      go();
      expect(letterInput(1, 1)).toHaveFocus();
      go();
      expect(letterInput(1, 1)).toHaveFocus();
    });

    it('keeps the cursor on the hole that completed the word, in the panel too, the other letters from another player', () => {
      const { cellStream, props } = start();
      cellStream.dispatch({ type: 'cellUpdated', sessionId: peerId, row: 0, column: 2, letter: 'B' } as GameEvent);
      press('AX');
      expect([word(0), document.activeElement]).toEqual(['XB', letterInput(0, 1)]);
      const [first, second] = within(screen.getByRole('group', { name: 'Définition' })).getAllByRole('button', { hidden: true }).filter((button) => button.tabIndex < 0);
      expect([first, second].map((tile) => tile!.hasAttribute('data-current'))).toEqual([true, false]);
      expect(props.onLocalFocusChange).toHaveBeenLastCalledWith({ row: 0, col: 1 }, 'across');
    });

    it('« Suivante » lights in a race for a word already full on arrival, since every letter there is the player’s', () => {
      const standings = players.map((p, seat) => ({ playerId: p.playerId, pseudonym: p.pseudonym, seat, percent: 0, rank: null, finishedAt: null, playing: true }));
      const initialEntries = cellsOf(0).map((c) => ({ ...c, letter: 'A' }));
      const lit = () => screen.queryByRole('button', { name: 'Définition suivante à remplir' });
      const { unmount } = renderScreen({ puzzle: twoWords, initialEntries, standings });
      act(() => letterInput(0, 1).focus());
      expect(lit()).not.toBeNull();
      unmount();
      renderScreen({ puzzle: twoWords, initialEntries });
      act(() => letterInput(0, 1).focus());
      expect(lit()).toBeNull();
    });

    it('« Suivante » lights for the word this player completed, found or not, never for one another player completed', () => {
      const { cellStream, rerenderScreen } = start();
      const lit = () => screen.queryByRole('button', { name: 'Définition suivante à remplir' });
      const theirs = (row: number, column: number) => cellStream.dispatch({ type: 'cellUpdated', sessionId: peerId, row, column, letter: 'L' } as GameEvent);
      press('A');
      theirs(0, 2);
      expect(lit()).toBeNull();
      act(() => rerenderScreen(lock(cellsOf(0), peerPlayerId)));
      expect(lit()).toBeNull();
      act(() => rerenderScreen({ puzzle: twoWords }));
      press('B');
      expect(lit()).not.toBeNull();
      act(() => rerenderScreen(lock(cellsOf(0))));
      expect(lit()).not.toBeNull();
      theirs(1, 1);
      theirs(1, 2);
      expect(lit()).toBeNull();
    });

    it('shows the letter the server kept when another one was typed as it locked', () => {
      const { cellStream, rerenderScreen } = start();
      press('AB');
      cellStream.dispatch(echo(0, 1, 'A'));
      cellStream.dispatch(echo(0, 2, 'B'));
      press('X');
      expect(word(0)).toBe('AX');
      act(() => rerenderScreen(lock(cellsOf(0))));
      expect(word(0)).toBe('AB');
      expect(within(screen.getByRole('group', { name: 'Définition' })).getByText('B')).toBeTruthy();
    });

    it('shows the letter the server kept when the cell locked while the connection was lost', () => {
      const { rerenderScreen } = start();
      press('AX');
      act(() => rerenderScreen({ ...lock(cellsOf(0), peerPlayerId), initialEntries: [{ row: 0, column: 1, letter: 'A' }, { row: 0, column: 2, letter: 'B' }] }));
      expect(word(0)).toBe('AB');
    });

    it('has its last letter replaced by the next one typed', () => {
      const { cellStream, props } = start();
      press('AX');
      cellStream.dispatch(reject(cellsOf(0)));
      press('B');
      expect([word(0), word(1)]).toEqual(['AB', '']);
      expect(props.onCellChange).toHaveBeenLastCalledWith(0, 2, 'B');
    });

    it('tells only the player who completed it that it is wrong', () => {
      const { cellStream } = start();
      cellStream.dispatch(reject(cellsOf(1)));
      expect(screen.queryByText('Pas encore ce mot-là')).toBeNull();
      press('AX');
      cellStream.dispatch(reject(cellsOf(0)));
      expect(screen.getByText('Pas encore ce mot-là')).toBeTruthy();
    });

    it('is not said to be full aloud once it is said to be wrong', () => {
      vi.useFakeTimers();
      try {
        const { cellStream } = start();
        press('AX');
        cellStream.dispatch(reject(cellsOf(0)));
        act(() => { vi.advanceTimersByTime(1000); });
        expect(screen.queryByText(/mot complet/)).toBeNull();
        press('B');
        act(() => { vi.advanceTimersByTime(1000); });
        expect(screen.getByText('B, lettre 2 sur 2, mot complet')).toBeInTheDocument();
      } finally {
        vi.useRealTimers();
      }
    });

    it('says nothing to the player whose letter was not the last one of the wrong word', () => {
      const { cellStream } = start();
      press('A');
      act(() => cellStream.dispatch({ type: 'cellUpdated', sessionId: peerId, row: 0, column: 2, letter: 'X' } as GameEvent));
      act(() => cellStream.dispatch(reject(cellsOf(0))));
      expect(screen.queryByText('Pas encore ce mot-là')).toBeNull();
    });
  });

  it('does not let a stale rejoin-replay snapshot clobber an unconfirmed local write', () => {
    const { props, cellStream, rerenderScreen } = renderScreen();
    const input = letterInput(0, 1);
    act(() => {
      input.focus();
    });
    act(() => {
      fireEvent.keyDown(input, { key: 'O' });
    });
    expect(input.value).toBe('O');
    // A pre-flush `lobbyState` snapshot lands after reconnect — it predates the local write reaching the server.
    act(() => {
      rerenderScreen({ initialEntries: [{ row: 0, column: 1, letter: '' }] });
    });
    expect(letterInput(0, 1).value).toBe('O');
    // The server's own-write echo confirms the value; a later snapshot matching it is a no-op.
    cellStream.dispatch({
      type: 'cellUpdated',
      sessionId: props.sessionId,
      row: 0,
      column: 1,
      letter: 'O',
      writtenAt: '2026-06-27T15:31:00Z',
    } as GameEvent);
    act(() => {
      rerenderScreen({ initialEntries: [{ row: 0, column: 1, letter: 'O' }] });
    });
    expect(letterInput(0, 1).value).toBe('O');
    // Once confirmed, a genuinely newer snapshot (e.g. a peer's later overwrite) still applies.
    act(() => {
      rerenderScreen({ initialEntries: [{ row: 0, column: 1, letter: 'U' }] });
    });
    expect(letterInput(0, 1).value).toBe('U');
  });

  describe('the snapshot that comes back after an absence', () => {
    const letter = (column: number, value: string | null, from: SessionId = peerId) =>
      ({ type: 'cellUpdated', sessionId: from, row: 0, column, letter: value, writtenAt: '2026-06-27T15:31:00Z' }) as GameEvent;
    const snapshot = (entries: ReadonlyArray<{ column: number; letter: string }>, more: object = {}) =>
      ({ type: 'lobbyState', state: 'IN_PROGRESS', game: { puzzle: { id: puzzle.id }, entries: entries.map((e) => ({ row: 0, sessionId: peerId, ...e })) }, ...more }) as unknown as GameEvent;

    it('takes away a letter somebody erased meanwhile', () => {
      const { cellStream } = renderScreen();
      cellStream.dispatch(letter(1, 'O'));
      cellStream.dispatch(letter(2, 'U'));
      cellStream.dispatch(snapshot([{ column: 2, letter: 'U' }]));
      expect(letterInput(0, 1).value).toBe('');
      expect(letterInput(0, 2).value).toBe('U');
    });

    it('keeps the letter the player typed over it, still on its way', () => {
      const { cellStream } = renderScreen();
      cellStream.dispatch(letter(1, 'O'));
      act(() => letterInput(0, 1).focus());
      act(() => void fireEvent.keyDown(letterInput(0, 1), { key: 'A' }));
      cellStream.dispatch(snapshot([]));
      expect(letterInput(0, 1).value).toBe('A');
    });

    it('shows a letter told by a later snapshot where the player had typed and erased one', () => {
      const { cellStream, rerenderScreen } = renderScreen();
      act(() => letterInput(0, 1).focus());
      act(() => void fireEvent.keyDown(letterInput(0, 1), { key: 'A' }));
      act(() => letterInput(0, 1).focus());
      act(() => void fireEvent.keyDown(letterInput(0, 1), { key: 'Backspace' }));
      expect(letterInput(0, 1).value).toBe('');
      cellStream.dispatch(snapshot([]));
      act(() => rerenderScreen({ initialEntries: [{ row: 0, column: 1, letter: 'U' }] }));
      expect(letterInput(0, 1).value).toBe('U');
    });

    it('gives way to what somebody else has written since, and to the snapshots after it', () => {
      const { cellStream, rerenderScreen } = renderScreen();
      act(() => letterInput(0, 1).focus());
      act(() => void fireEvent.keyDown(letterInput(0, 1), { key: 'A' }));
      cellStream.dispatch(letter(1, 'O'));
      act(() => rerenderScreen({ initialEntries: [{ row: 0, column: 1, letter: 'U' }] }));
      expect(letterInput(0, 1).value).toBe('U');
    });

    it('erases nothing in a race before the player is recognised, nor from another grid', () => {
      const { cellStream } = renderScreen();
      cellStream.dispatch(letter(1, 'O', selfId));
      cellStream.dispatch(snapshot([], { mode: 'RACE' }));
      cellStream.dispatch(snapshot([], { game: { puzzle: { id: 'another' }, entries: [] } }));
      expect(letterInput(0, 1).value).toBe('O');
    });
  });

  it('wires the leave control', () => {
    const { props } = renderScreen();
    fireEvent.click(screen.getByRole('button', { name: 'Retour' }));
    expect(props.onLeave).toHaveBeenCalled();
  });

  it('is axe-clean in progress (ADR-0050)', async () => {
    const { container } = renderScreen();
    await expectAxeClean(container);
  });

  it('is axe-clean when completed (ADR-0050)', async () => {
    const { container } = renderScreen({ isCompleted: true, frozenAtMs: 60_000 });
    await expectAxeClean(container);
  });
});

describe('v2 CoopPresenceLayer', () => {
  function open(validated: ReadonlySet<string> = new Set()) {
    const stream = makeStream();
    const { container } = render(
      <CoopPresenceLayer subscribeToRemotePresence={stream.subscribe} currentSessionId={selfId} playersBySessionId={playersBySessionId} validatedPositions={validated} />,
    );
    const go = (sessionId: SessionId, column: number | null, direction: 'across' | 'down' = 'across') => act(() => stream.dispatch({ type: 'presenceUpdated', sessionId, row: column === null ? null : 0, column, direction: column === null ? null : direction } as GameEvent));
    return { go, cursors: () => [...container.querySelectorAll<HTMLElement>('[data-cursor]')] };
  }

  it('shows the cell of each other player with their initial, not their whole word', () => {
    const { go, cursors } = open();
    expect(cursors()).toEqual([]);
    go(selfId, 2);
    expect(cursors()).toEqual([]);
    go(peerId, 1);
    expect(cursors().map((c) => [c.textContent, c.style.transform])).toEqual([['A', 'translate(58px, 0px)']]);
  });

  it('points the way the other player writes, and follows a turn', () => {
    const { go, cursors } = open();
    const headings = () => cursors().map((c) => c.querySelector('[data-heading]')?.getAttribute('data-heading'));
    go(peerId, 1);
    expect(headings()).toEqual(['across']);
    go(peerId, 1, 'down');
    expect(headings()).toEqual(['down']);
  });

  it('moves the same cursor from cell to cell, so that it can glide', () => {
    const { go, cursors } = open();
    go(peerId, 1);
    const [cursor] = cursors();
    go(peerId, 2);
    expect(cursors()).toEqual([cursor]);
    expect(cursor!.style.transform).toBe('translate(116px, 0px)');
  });

  it('leaves with the player, and does not cover a found letter', () => {
    const { go, cursors } = open(new Set(['0,2']));
    go(peerId, 2);
    expect(cursors()).toEqual([]);
    go(peerId, 1);
    expect(cursors()).toHaveLength(1);
    go(peerId, null);
    expect(cursors()).toEqual([]);
  });
});

describe('v2 LiveCoopScreen — claim ownership (ADR-0098 §6)', () => {
  it('hides the claim button until the game is ownerless', () => {
    const { rerenderScreen } = renderScreen({ onClaim: vi.fn().mockResolvedValue(undefined) });
    expect(screen.queryByRole('button', { name: 'Reprendre la partie' })).toBeNull();
    rerenderScreen({ ownerless: true });
    expect(screen.getByRole('button', { name: 'Reprendre la partie' })).toBeTruthy();
  });

  it('calls onClaim when the claim button is pressed, then hides it once ownership is re-established', async () => {
    const onClaim = vi.fn().mockResolvedValue(undefined);
    const { rerenderScreen } = renderScreen({ onClaim });
    rerenderScreen({ ownerless: true });
    fireEvent.click(screen.getByRole('button', { name: 'Reprendre la partie' }));
    expect(onClaim).toHaveBeenCalledTimes(1);
    await waitFor(() => expect(screen.queryByRole('button', { name: /Reprise/ })).toBeNull());
    // The server broadcasts the new owner; the affordance disappears.
    rerenderScreen({ ownerless: false });
    expect(screen.queryByRole('button', { name: 'Reprendre la partie' })).toBeNull();
  });

  it('never offers the claim affordance when no onClaim seam is wired', () => {
    renderScreen({ ownerless: true });
    expect(screen.queryByRole('button', { name: 'Reprendre la partie' })).toBeNull();
  });

  it('shows the claim banner from the snapshot `ownerless` flag on mount — no live event needed (reload path)', () => {
    renderScreen({ ownerless: true, onClaim: vi.fn().mockResolvedValue(undefined) });
    expect(screen.getByRole('button', { name: 'Reprendre la partie' })).toBeTruthy();
  });

  it('hides the claim banner for a non-ownerless snapshot (owner does not see the claim for their own game)', () => {
    renderScreen({ ownerless: false, onClaim: vi.fn().mockResolvedValue(undefined) });
    expect(screen.queryByRole('button', { name: 'Reprendre la partie' })).toBeNull();
  });

  it('the ownerless claim banner is axe-clean (ADR-0050)', async () => {
    const { container } = renderScreen({ ownerless: true, onClaim: vi.fn().mockResolvedValue(undefined) });
    await expectAxeClean(container);
  });
});
