import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { createMemoryHistory, createRootRoute, createRoute, createRouter, RouterProvider } from '@tanstack/react-router';
import { useState, type ReactNode } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { CustomPuzzles, PuzzleRepository, PuzzleSolver } from '@/application';
import type { Instant, Player, PlayerId, Pseudonym, SessionId } from '@/domain/game';
import type { Puzzle } from '@/domain';
import { AnnouncerProvider } from '@/ui/components/a11y/Announcer';
import { PlayScreen } from '@/ui/play/PlayScreen';
import { LiveCoopScreen } from '@/ui/v2/multiplayer/LiveCoopScreen';
import { createInMemorySoloEntriesStore } from './fixtures/inMemorySoloEntriesStore';

// Three words of three letters side by side, all going down.
const puzzle: Puzzle = {
  id: 'grid-1', title: 't', language: 'fr', width: 3, height: 4, hintsAllowed: 0, hintsRemaining: 0,
  cells: [0, 1, 2].flatMap((col) => [
    { kind: 'definition' as const, position: { row: 0, col }, clues: [{ text: `Mot ${col}`, arrow: 'down' as const }] as const },
    ...[1, 2, 3].map((row) => ({ kind: 'letter' as const, position: { row, col }, entry: '' })),
  ]),
};
type Letters = ReadonlyArray<{ row: number; column: number; letter: string }>;

/** Set by the screen on show: the server finds the first word right. */
let confirmFirstWord: () => void;
/** The letters of the whole game, sent again after a lost connection. */
let snapshot: (letters: Letters) => void;

const solo = (written: Letters, grid = puzzle) => {
  const store = createInMemorySoloEntriesStore();
  for (const { row, column, letter } of written) store.save(grid.id, row, column, letter);
  const checkWord = () => new Promise<boolean>((resolve) => { confirmFirstWord = () => resolve(true); });
  return <PlayScreen puzzle={{ ...grid, custom: { confirmWords: true } }} customPuzzles={{ checkWord } as unknown as CustomPuzzles} puzzleRepository={{} as PuzzleRepository} puzzleSolver={{ validate: async () => ({ solved: false }) } as unknown as PuzzleSolver} soloEntriesStore={store} />;
};
const together = (written: Letters, onLocalFocusChange = vi.fn()) => {
  const sessionId = 'session-1' as SessionId;
  const me: Player = { playerId: 'player-1' as PlayerId, sessionId, pseudonym: 'Moi' as Pseudonym, joinedAt: '2026-06-27T15:30:00Z' as Instant };
  const Together = () => {
    const [locked, setLocked] = useState<ReadonlyArray<{ row: number; column: number; lockedBy: PlayerId }>>([]);
    const [entries, setEntries] = useState(written);
    snapshot = setEntries;
    confirmFirstWord = () => setLocked([1, 2, 3].map((row) => ({ row, column: 0, lockedBy: me.playerId })));
    return (
      <LiveCoopScreen
        puzzle={puzzle} startedAt={me.joinedAt} isCompleted={false} sessionId={sessionId} currentPlayerId={me.playerId} players={[me]}
        playersBySessionId={new Map([[sessionId, me]])} initialEntries={entries} lockedPositions={locked} onCellChange={vi.fn()} onLocalFocusChange={onLocalFocusChange}
        subscribeToRemoteCellUpdates={() => () => {}} subscribeToRemotePresence={() => () => {}} onLeave={vi.fn()}
      />
    );
  };
  return <Together />;
};

const column = (col: number) => [1, 2, 3].map((row) => document.querySelector<HTMLInputElement>(`input[data-row="${row}"][data-col="${col}"]`)!.value).join('');
const press = (...names: string[]) => names.forEach((name) => {
  const button = screen.getByRole('button', { name });
  // A key answers as soon as it is touched, an arrow once released.
  fireEvent.pointerDown(button);
  fireEvent.click(button, { detail: 1 });
});

const type = (letters: string) => [...letters].forEach((key) => fireEvent.keyDown(document.activeElement!, { key }));

async function open(screenOf: ReactNode) {
  const root = createRootRoute();
  const route = createRoute({ getParentRoute: () => root, path: '/', component: () => <AnnouncerProvider>{screenOf}</AnnouncerProvider> });
  render(<RouterProvider router={createRouter({ routeTree: root.addChildren([route]), history: createMemoryHistory() })} />);
  await waitFor(() => expect(document.querySelector('input[data-row="1"]')).not.toBeNull());
}

/** The cell that has the focus, and the word shown as in hand around it. */
const inHand = () => {
  const { row, col } = (document.activeElement as HTMLElement).dataset;
  const word = [...document.querySelectorAll('[data-cell-state="active"], [data-cell-state="activeWord"]')].filter((face) => !face.closest('[data-picture]')).map((face) => face.parentElement!.dataset);
  return { cell: row && `${row},${col}`, word: word.map((c) => `${c.row},${c.col}`).sort() };
};
const device = (touch: boolean) => {
  beforeEach(() => {
    vi.stubGlobal('matchMedia', (query: string) => ({ matches: touch && query.includes('coarse'), media: query, addEventListener: () => {}, removeEventListener: () => {} }));
  });
  afterEach(() => vi.unstubAllGlobals());
};
const SCREENS = [['alone', solo], ['together', together]] as const;
const full = [0, 1, 2].flatMap((col) => [1, 2, 3].map((row) => ({ row, column: col, letter: 'X' })));

describe.each([['a phone', true], ['a computer', false]] as const)('Arriving on a grid, on %s', (_, touch) => {
  device(touch);

  describe.each(SCREENS)('%s', (__, screenOf) => {
    it('the cell to write of the clue on show is in hand, along its word', async () => {
      await open(screenOf([1, 2, 3].map((row) => ({ row, column: 0, letter: 'X' })).concat({ row: 1, column: 1, letter: 'Y' })));
      expect(screen.getByRole('group', { name: 'Définition' })).toHaveTextContent('Mot 1');
      expect(inHand()).toEqual({ cell: '2,1', word: ['1,1', '2,1', '3,1'] });
      fireEvent.keyDown(document.activeElement!, { key: 'A' });
      expect(column(1)).toBe('YA');
    });

    it('a dialog open over it keeps the focus', async () => {
      const dialog = document.createElement('div');
      dialog.setAttribute('role', 'dialog');
      const button = dialog.appendChild(document.createElement('button'));
      document.body.append(dialog);
      button.focus();
      await open(screenOf([]));
      expect(button).toHaveFocus();
      expect(inHand().word).toEqual(['1,0', '2,0', '3,0']);
      dialog.remove();
    });
  });

  it('together, letters that arrive later leave the cursor where the player put it', async () => {
    const onLocalFocusChange = vi.fn();
    await open(together([], onLocalFocusChange));
    // The others learn of one cell, not of a path to it.
    expect(onLocalFocusChange.mock.calls.filter(([cell]) => cell)).toEqual([[{ row: 1, col: 0 }, 'down']]);
    act(() => document.querySelector<HTMLInputElement>('input[data-row="2"][data-col="2"]')!.focus());
    act(() => snapshot([{ row: 1, column: 0, letter: 'X' }]));
    expect(column(0)).toBe('X');
    expect(inHand().cell).toBe('2,2');
    expect(onLocalFocusChange).toHaveBeenCalledTimes(3);
  });

  it('a finished grid opens with no cell in hand', async () => {
    const store = createInMemorySoloEntriesStore();
    for (const { row, column: col, letter } of full) {
      store.save(puzzle.id, row, col, letter);
      store.lockCell(puzzle.id, row, col);
    }
    await open(<PlayScreen puzzle={puzzle} puzzleRepository={{ listDailySummaries: async () => ({ items: [], hasMore: false }) } as unknown as PuzzleRepository} puzzleSolver={{} as PuzzleSolver} soloEntriesStore={store} />);
    expect(inHand()).toEqual({ cell: undefined, word: [] });
  });

  it('the first press on the cell in hand keeps its word, the second takes the one that crosses it', async () => {
    // Down from (1,1), down to (2,3), and across the second row between the two.
    const crossed: Puzzle = {
      ...puzzle, width: 4, height: 3,
      cells: [
        { kind: 'definition', position: { row: 0, col: 1 }, clues: [{ text: 'Gauche', arrow: 'down' }] },
        { kind: 'definition', position: { row: 0, col: 3 }, clues: [{ text: 'Droite', arrow: 'down' }] },
        { kind: 'definition', position: { row: 2, col: 0 }, clues: [{ text: 'Rangée', arrow: 'right' }] },
        ...[[1, 1], [1, 3], [2, 1], [2, 2], [2, 3]].map(([row, col]) => ({ kind: 'letter' as const, position: { row: row!, col: col! }, entry: '' })),
      ],
    };
    await open(solo([[1, 1], [1, 3], [2, 3]].map(([row, col]) => ({ row: row!, column: col!, letter: 'X' })), crossed));
    const across = { cell: '2,1', word: ['2,1', '2,2', '2,3'] };
    expect(inHand()).toEqual(across);
    fireEvent.click(document.activeElement!.parentElement!);
    expect(inHand()).toEqual(across);
    fireEvent.click(document.activeElement!.parentElement!);
    expect(inHand()).toEqual({ cell: '2,1', word: ['1,1', '2,1'] });
  });
});

describe.each(SCREENS)('On a phone, right after arriving — %s', (_, screenOf) => {
  device(true);

  it('the next clue is written along its own direction', async () => {
    await open(screenOf([]));
    press('Définition suivante', 'A', 'B', 'C');
    expect([column(0), column(1)]).toEqual(['', 'ABC']);
  });

  it('the previous clue is the one before the clue on show', async () => {
    await open(screenOf([]));
    press('Définition précédente', 'A', 'B', 'C');
    expect(column(2)).toBe('ABC');
  });

  it('the first letters go to the empty cells of the clue on show', async () => {
    await open(screenOf([{ row: 1, column: 0, letter: 'X' }]));
    press('A', 'B');
    expect(column(0)).toBe('XAB');
  });

  it('two letters in the same instant still take two cells', async () => {
    await open(screenOf([]));
    const [a, b] = ['A', 'B'].map((name) => screen.getByRole('button', { name }));
    act(() => [a, b].forEach((key) => key!.dispatchEvent(new MouseEvent('pointerdown', { bubbles: true }))));
    expect(column(0)).toBe('AB');
  });

  it('the keys do nothing more on the word just found, until the next clue is asked for', async () => {
    await open(screenOf([1, 2].map((row) => ({ row, column: 0, letter: 'X' }))));
    press('A');
    await act(async () => confirmFirstWord());
    press('B', 'Effacer');
    expect([column(0), column(1)]).toEqual(['XXA', '']);
    press('Définition suivante à remplir', 'B');
    expect([column(0), column(1)]).toEqual(['XXA', 'B']);
  });

  it('on a full grid, the first key replaces the letter in hand', async () => {
    await open(screenOf(full));
    expect(inHand().cell).toBe('1,0');
    // Alone, a full grid is checked on arrival and takes no letter until the answer.
    await waitFor(() => {
      press('A');
      expect(column(0)).toBe('AXX');
    });
  });

  it('erasing starts from the cell in hand', async () => {
    await open(screenOf([{ row: 1, column: 0, letter: 'X' }]));
    press('Effacer');
    expect(column(0)).toBe('');
    expect(inHand().cell).toBe('1,0');
  });
});

describe.each([['a phone', true], ['a computer', false]] as const)('« Suivante » from a full word, on %s', (_, touch) => {
  device(touch);
  const word = (col: number) => [1, 2, 3].map((row) => ({ row, column: col, letter: 'X' }));
  const lit = () => screen.queryByRole('button', { name: 'Définition suivante à remplir' });

  describe.each(SCREENS)('%s', (__, screenOf) => {
    it('leads to the next word with an empty cell, over a full one', async () => {
      await open(screenOf([...word(1), { row: 1, column: 2, letter: 'X' }, { row: 1, column: 0, letter: 'X' }, { row: 2, column: 0, letter: 'X' }]));
      expect(inHand().cell).toBe('3,0');
      expect(lit()).toBeNull();
      type('Y');
      expect(lit()).not.toBeNull();
      press('Définition suivante à remplir');
      expect(inHand().cell).toBe('2,2');
      expect(lit()).toBeNull();
    });

    it('is back to its order as soon as a letter is erased', async () => {
      await open(screenOf([]));
      type('XXX');
      expect(lit()).not.toBeNull();
      fireEvent.keyDown(document.activeElement!, { key: 'Backspace' });
      expect(lit()).toBeNull();
    });

    it('keeps the order of the keyboard and of « Précédente »', async () => {
      await open(screenOf([...word(1), { row: 1, column: 0, letter: 'X' }, { row: 2, column: 0, letter: 'X' }]));
      type('X');
      expect(lit()).not.toBeNull();
      fireEvent.keyDown(document.activeElement!, { key: 'Tab' });
      expect(inHand().cell).toBe('1,1');
      press('Définition précédente', 'Définition précédente');
      expect(inHand().cell).toBe('1,2');
    });

    it('is as usual on a full grid', async () => {
      await open(screenOf(full));
      expect(lit()).toBeNull();
      press('Définition suivante');
      expect(inHand().cell).toBe('1,1');
    });
  });

  it.each(SCREENS)('stays lit once the word is found, %s', async (__, screenOf) => {
    await open(screenOf([]));
    type('XXX');
    await act(async () => confirmFirstWord());
    expect(lit()).not.toBeNull();
  });
});
