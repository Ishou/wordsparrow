import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { createMemoryHistory, createRootRoute, createRoute, createRouter, RouterProvider } from '@tanstack/react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { CustomPuzzles, FilledCellInput, PuzzleRepository, PuzzleSolver } from '@/application';
import type { Puzzle } from '@/domain';
import { AnnouncerProvider } from '@/ui/components/a11y/Announcer';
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
  render(<AnnouncerProvider><RouterProvider router={createRouter({ routeTree: rootRoute.addChildren([route]), history: createMemoryHistory() })} /></AnnouncerProvider>);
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

const row = (r: number) => [1, 2, 3].map((col) => cell(r, col).value).join('');
const press = (keys: ReadonlyArray<string>) => keys.forEach((key) => fireEvent.keyDown(document.activeElement!, { key }));

/** A grid whose server answers, in order, when the test says so. */
async function openWaiting(custom: Puzzle['custom'] = { confirmWords: true }) {
  const waiting: Array<{ resolve: (correct: boolean) => void; reject: (e: Error) => void }> = [];
  const checkWord = vi.fn(() => new Promise<boolean>((resolve, reject) => { waiting.push({ resolve, reject }); }));
  await open(custom, checkWord as never);
  const answer = (correct: boolean | Error) => act(async () => {
    const next = waiting.shift()!;
    if (correct instanceof Error) next.reject(correct);
    else next.resolve(correct);
  });
  act(() => cell(0, 1).focus());
  return { checkWord, answer };
}

describe('PlayScreen — a word just completed', () => {
  beforeEach(() => {
    store = createInMemorySoloEntriesStore();
  });
  afterEach(() => vi.useRealTimers());

  it('keeps the cursor once it is right, and takes no more letters', async () => {
    const { answer } = await openWaiting();
    press([...'ABC']);
    await answer(true);
    vi.useFakeTimers();
    act(() => { vi.advanceTimersByTime(5000); });
    expect(cell(0, 3)).toHaveFocus();
    press([...'DE', 'Backspace']);
    expect([row(0), row(1)]).toEqual(['ABC', '']);
    expect(cell(0, 3)).toHaveFocus();
    expect(within(screen.getByRole('group', { name: 'Définition' })).getByText('Mot 0')).toBeInTheDocument();
  });

  it.each(['Tab', 'Définition suivante'])('leaves the player to go on by « %s », over the words already found', async (way) => {
    const { answer } = await openWaiting();
    const go = () => (way === 'Tab' ? press(['Tab']) : fireEvent.click(screen.getByRole('button', { name: /^Définition suivante/ })));
    press([...'ABC']);
    await answer(true);
    go();
    expect(cell(1, 1)).toHaveFocus();
    press(['D']);
    go();
    expect(cell(1, 2)).toHaveFocus();
    expect([row(0), row(1)]).toEqual(['ABC', 'D']);
  });

  it('comes back right when its last letter was changed before the answer', async () => {
    const { answer } = await openWaiting();
    press([...'ABCX']);
    expect(row(0)).toBe('ABX');
    await answer(true);
    await answer(false);
    expect([row(0), lockedCount()]).toEqual(['ABC', 3]);
    expect(store.load('grid-1').map((e) => e.letter).join('')).toBe('ABC');
    expect(screen.queryByText('Pas encore ce mot-là')).toBeNull();
  });

  it('keeps the cursor on the hole it was completed by, and comes back right after a letter too many', async () => {
    const { answer } = await openWaiting();
    press(['A']);
    act(() => cell(0, 3).focus());
    press(['C']);
    act(() => cell(0, 2).focus());
    press(['B', 'X']);
    expect([row(0), cell(0, 2)]).toEqual(['AXC', document.activeElement]);
    await answer(true);
    expect([row(0), lockedCount()]).toEqual(['ABC', 3]);
    expect(cell(0, 2)).toHaveFocus();
    press(['C', 'X']);
    expect([row(0), row(1)]).toEqual(['ABC', '']);
    expect(cell(0, 2)).toHaveFocus();
  });

  it('comes back right when one of its letters was erased before the answer', async () => {
    const { answer } = await openWaiting();
    press([...'ABC', 'Backspace']);
    expect(row(0)).toBe('AB');
    await answer(true);
    expect([row(0), lockedCount()]).toEqual(['ABC', 3]);
  });

  it('is checked again when its last letter is corrected, before or after the answer', async () => {
    const { answer } = await openWaiting();
    press([...'ABXY']);
    await answer(false);
    expect(screen.queryByText('Pas encore ce mot-là')).toBeNull();
    await answer(false);
    expect(screen.getByText('Pas encore ce mot-là')).toBeTruthy();
    press(['C']);
    await answer(true);
    expect([row(0), lockedCount()]).toEqual(['ABC', 3]);
  });

  it('leaves the keys under the result of a grid just finished, until it is closed', async () => {
    const { answer } = await openWaiting();
    const keys = () => screen.queryAllByRole('button', { name: 'Effacer', hidden: true });
    press([...'ABC', 'Tab', ...'DEF']);
    await answer(true);
    await answer(true);
    await screen.findByRole('dialog', { name: 'Grille terminée' });
    expect(keys()).toHaveLength(1);
    fireEvent.click(screen.getByRole('button', { name: 'Revoir la grille' }));
    expect(keys()).toEqual([]);
  });

  it('is not said to be full aloud once it is said to be wrong', async () => {
    const { answer } = await openWaiting();
    vi.useFakeTimers();
    press([...'ABX']);
    await answer(false);
    act(() => { vi.advanceTimersByTime(1000); });
    expect(screen.queryByText(/mot complet/)).toBeNull();
    press(['D']);
    act(() => { vi.advanceTimersByTime(1000); });
    expect(screen.getByText('D, lettre 3 sur 3, mot complet')).toBeInTheDocument();
  });

  it('says so when it is wrong, for as long as it takes to read', async () => {
    const { answer } = await openWaiting();
    press([...'ABX']);
    vi.useFakeTimers();
    await answer(false);
    expect(screen.getByText('Pas encore ce mot-là')).toBeTruthy();
    expect(row(0)).toBe('ABX');
    act(() => { vi.advanceTimersByTime(3000); });
    expect(screen.queryByText('Pas encore ce mot-là')).toBeNull();
  });

  it.each([[{ confirmWords: true }], [{ confirmWords: false }]])('has its last letter replaced by the next one typed, with %o', async (custom) => {
    await openWaiting(custom);
    press([...'ABCD']);
    expect([row(0), row(1)]).toEqual(['ABD', '']);
  });

  it('gives the hand back at once when another cell is touched', async () => {
    const { answer } = await openWaiting();
    press([...'ABC']);
    fireEvent.click(cell(1, 2).parentElement!);
    press(['E']);
    expect(row(1)).toBe('E');
    await answer(true);
    expect(document.activeElement).toBe(cell(1, 3));
  });

  it('has its last letter replaced by a phone keyboard that only sends input events', async () => {
    await openWaiting();
    for (const data of 'ABCD') {
      const target = document.activeElement as HTMLInputElement;
      target.value = data;
      fireEvent(target, new InputEvent('input', { bubbles: true, data, inputType: 'insertText' }));
    }
    expect([row(0), row(1)]).toEqual(['ABD', '']);
  });
});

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

  it.each([[{ confirmWords: false }], [undefined]])('says nothing while typing with %o', async (custom) => {
    const { checkWord } = await open(custom);
    type(0, 'ABC');
    expect(checkWord).not.toHaveBeenCalled();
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
