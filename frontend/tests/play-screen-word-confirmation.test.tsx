import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { createMemoryHistory, createRootRoute, createRoute, createRouter, RouterProvider } from '@tanstack/react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { CustomPuzzles, FilledCellInput, PuzzleRepository, PuzzleSolver } from '@/application';
import type { Puzzle } from '@/domain';
import { AuthProvider } from '@/ui/components/auth';
import { PlayScreen } from '@/ui/play/PlayScreen';
import { createInMemorySoloEntriesStore } from './fixtures/inMemorySoloEntriesStore';

// Two stacked words: ABC on the first row, DEF on the second.
const SOLUTION = ['ABC', 'DEF'];
const puzzleWith = (custom?: Puzzle['custom']): Puzzle => ({
  id: 'grid-1', title: 't', language: 'fr', width: 4, height: 2, hintsAllowed: 3, hintsRemaining: 3, custom,
  cells: SOLUTION.flatMap((word, row) => [
    { kind: 'definition' as const, position: { row, col: 0 }, clues: [{ text: `Mot ${row}`, arrow: 'right' as const }] as const },
    ...[...word].map((_, i) => ({ kind: 'letter' as const, position: { row, col: i + 1 }, entry: '' })),
  ]),
});
const isRight = (cells: ReadonlyArray<FilledCellInput>) => cells.every((c) => SOLUTION[c.row][c.column - 1] === c.letter);

async function open(custom?: Puzzle['custom'], checkWord = vi.fn(async (_id: string, cells: ReadonlyArray<FilledCellInput>) => isRight(cells))) {
  const puzzle = puzzleWith(custom);
  const listDailySummaries = vi.fn(async () => ({ items: [], hasMore: false }));
  const trackEvent = vi.fn();
  const rootRoute = createRootRoute();
  const route = createRoute({
    getParentRoute: () => rootRoute,
    path: '/',
    component: () => (
      <AuthProvider authClient={{ whoami: async () => null } as never} getPseudonym={() => 'Lapin 1'}>
        <PlayScreen
          puzzle={puzzle}
          puzzleRepository={{ listDailySummaries } as unknown as PuzzleRepository}
          puzzleSolver={{ validate: async (_: string, cells: ReadonlyArray<FilledCellInput>) => ({ solved: isRight(cells) }) } as unknown as PuzzleSolver}
          customPuzzles={{ checkWord } as unknown as CustomPuzzles}
          soloEntriesStore={store}
          analytics={{ trackEvent } as never}
        />
      </AuthProvider>
    ),
  });
  render(<RouterProvider router={createRouter({ routeTree: rootRoute.addChildren([route]), history: createMemoryHistory() })} />);
  await waitFor(() => expect(cell(0, 1)).not.toBeNull());
  return { checkWord, listDailySummaries, trackEvent };
}

const cell = (row: number, col: number) => document.querySelector<HTMLInputElement>(`input[data-row="${row}"][data-col="${col}"]`)!;
const lockedCount = () => document.querySelectorAll('input[data-cell-kind="letter"][readonly]').length;
function type(row: number, word: string, col = 1) {
  [...word].forEach((letter, i) => {
    const input = cell(row, col + i);
    act(() => input.focus());
    fireEvent.keyDown(input, { key: letter });
  });
}

let store: ReturnType<typeof createInMemorySoloEntriesStore>;

describe('PlayScreen — a custom grid (ADR-0128)', () => {
  beforeEach(() => {
    store = createInMemorySoloEntriesStore();
  });
  afterEach(() => vi.restoreAllMocks());

  it('locks a right word as soon as it is complete, and not a wrong one', async () => {
    const { checkWord } = await open({ confirmWords: true });
    type(0, 'AB');
    expect(checkWord).not.toHaveBeenCalled();
    type(1, 'DEX');
    await waitFor(() => expect(checkWord).toHaveBeenCalledTimes(1));
    expect(lockedCount()).toBe(0);

    type(0, 'C', 3);
    await waitFor(() => expect(lockedCount()).toBe(3));
    expect(store.loadLockedCells('grid-1')).toHaveLength(3);
  });

  it('takes the next letters in the next word while the confirmed one still celebrates', async () => {
    await open({ confirmWords: true });
    type(0, 'ABC');
    await waitFor(() => expect(lockedCount()).toBe(3));
    for (const letter of 'DE') fireEvent.keyDown(document.activeElement!, { key: letter });
    expect([cell(1, 1).value, cell(1, 2).value]).toEqual(['D', 'E']);
    expect(cell(0, 1).parentElement!.style.animationDelay).not.toBe('');
  });

  it.each([[{ confirmWords: false }], [undefined]])('says nothing while typing with %o', async (custom) => {
    const { checkWord } = await open(custom);
    type(0, 'ABC');
    expect(checkWord).not.toHaveBeenCalled();
    expect(lockedCount()).toBe(0);
  });

  it('drops an answer that comes after the word has changed', async () => {
    let answer: (correct: boolean) => void = () => {};
    const checkWord = vi.fn(() => new Promise<boolean>((resolve) => { answer = resolve; }));
    await open({ confirmWords: true }, checkWord as never);
    type(0, 'ABC');
    await waitFor(() => expect(checkWord).toHaveBeenCalled());
    const first = answer;
    type(0, 'X', 3);
    await act(async () => first(true));
    expect(lockedCount()).toBe(0);
  });

  it('confirms at opening the words completed out of reach of the server', async () => {
    [...'ABC'].forEach((letter, i) => store.save('grid-1', 0, i + 1, letter));
    await open({ confirmWords: true });
    await waitFor(() => expect(lockedCount()).toBe(3));
  });

  it('ends without mentioning the daily, and is counted apart', async () => {
    const { listDailySummaries, trackEvent } = await open({ confirmWords: true });
    type(0, 'ABC');
    type(1, 'DEF');
    expect(await screen.findByRole('dialog', { name: 'Grille terminée' })).toBeInTheDocument();
    expect(screen.queryByText('Nouvelle grille demain')).toBeNull();
    expect(listDailySummaries).not.toHaveBeenCalled();
    // The finish is reported in an effect, which can run just after the dialog is in the page.
    await waitFor(() => expect(trackEvent.mock.calls.map((c) => c.slice(1, 3))).toEqual([
      ['grid_started:v1', 'gridSize=4x2;mode=custom'],
      ['grid_finished:v1', 'gridSize=4x2;mode=custom'],
    ]));
  });
});
