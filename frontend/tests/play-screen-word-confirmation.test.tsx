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

describe('PlayScreen — letters typed before the server answers', () => {
  beforeEach(() => {
    store = createInMemorySoloEntriesStore();
  });
  afterEach(() => vi.useRealTimers());

  it('puts them in the next word, in order, once the word is right', async () => {
    const { answer } = await openWaiting();
    press([...'ABCDE']);
    expect([row(0), row(1)]).toEqual(['ABC', '']);
    await answer(true);
    expect([row(0), row(1)]).toEqual(['ABC', 'DE']);
    press(['F']);
    await answer(true);
    expect(lockedCount()).toBe(6);
  });

  it('leaves the keys under the result of a grid just finished, until it is closed', async () => {
    const { answer } = await openWaiting();
    const keys = () => screen.queryAllByRole('button', { name: 'Effacer', hidden: true });
    press([...'ABCDEF']);
    await answer(true);
    await answer(true);
    await screen.findByRole('dialog', { name: 'Grille terminée' });
    expect(keys()).toHaveLength(1);
    fireEvent.click(screen.getByRole('button', { name: 'Revoir la grille' }));
    expect(keys()).toEqual([]);
  });

  it('corrects the last cell with them once the word is wrong, each with its own answer', async () => {
    const { answer } = await openWaiting();
    press([...'ABXCD']);
    await answer(false);
    expect([row(0), row(1)]).toEqual(['ABC', '']);
    await answer(true);
    expect([row(0), row(1)]).toEqual(['ABC', 'D']);
  });

  it('says so when the word is wrong, for as long as it takes to read', async () => {
    const { answer } = await openWaiting();
    press([...'ABX']);
    vi.useFakeTimers();
    await answer(false);
    expect(screen.getByText('Pas encore ce mot-là')).toBeTruthy();
    expect(row(0)).toBe('ABX');
    act(() => { vi.advanceTimersByTime(3000); });
    expect(screen.queryByText('Pas encore ce mot-là')).toBeNull();
  });

  it('corrects the last cell with them when the check fails', async () => {
    const { answer } = await openWaiting();
    press([...'ABXC']);
    await answer(new Error('offline'));
    expect(row(0)).toBe('ABC');
  });

  it.each([[true, 3], [false, 0]])('puts them in the next word after two seconds without an answer, and leaves them there once it comes: %s', async (verdict, locked) => {
    const { answer } = await openWaiting();
    vi.useFakeTimers();
    press([...'ABCDE']);
    act(() => { vi.advanceTimersByTime(1999); });
    expect([row(0), row(1)]).toEqual(['ABC', '']);
    act(() => { vi.advanceTimersByTime(1); });
    expect([row(0), row(1)]).toEqual(['ABC', 'DE']);
    await answer(verdict);
    expect(lockedCount()).toBe(locked);
    expect([row(0), row(1)]).toEqual(['ABC', 'DE']);
    expect(document.activeElement).toBe(cell(1, 3));
  });

  it('goes to the next word after two seconds without an answer, even with no letter waiting', async () => {
    await openWaiting();
    vi.useFakeTimers();
    press([...'ABC']);
    act(() => { vi.advanceTimersByTime(2000); });
    press(['D']);
    expect([row(0), row(1)]).toEqual(['ABC', 'D']);
  });

  it('leaves the focus to a button pressed meanwhile, and goes on once back in the grid', async () => {
    await openWaiting();
    vi.useFakeTimers();
    press([...'ABCD']);
    const button = screen.getByRole('button', { name: 'Vérifier' });
    act(() => button.focus());
    act(() => { vi.advanceTimersByTime(2000); });
    expect(document.activeElement).toBe(button);
    act(() => cell(0, 3).focus());
    act(() => { vi.advanceTimersByTime(2000); });
    expect([row(0), row(1)]).toEqual(['ABC', 'D']);
  });

  it('stays on a word the server has refused', async () => {
    const { answer } = await openWaiting();
    vi.useFakeTimers();
    press([...'ABX']);
    await answer(false);
    act(() => { vi.advanceTimersByTime(3000); });
    press(['C']);
    expect([row(0), row(1)]).toEqual(['ABC', '']);
  });

  it('corrects the last cell after two seconds once no cell is empty', async () => {
    [...'DEF'].forEach((letter, i) => store.save('grid-1', 1, i + 1, letter));
    await openWaiting();
    vi.useFakeTimers();
    press([...'ABX']);
    // The full grid is checked as a whole first, and takes no letter meanwhile.
    await act(async () => {});
    press(['C']);
    act(() => { vi.advanceTimersByTime(2000); });
    expect([row(0), row(1)]).toEqual(['ABC', 'DEF']);
  });

  it.each([['Backspace', 'D', [1, 2]], ['ArrowLeft', 'DE', [1, 2]], ['Tab', 'DE', [0, 1]]] as const)('acts at once on %s, after the letters that were waiting', async (key, next, [r, c]) => {
    await openWaiting();
    press([...'ABCDE', key]);
    expect([row(0), row(1)]).toEqual(['ABC', next]);
    expect(document.activeElement).toBe(cell(r, c));
  });

  it('erases the last letter of the word at once when no other letter waits', async () => {
    await openWaiting();
    press([...'ABC', 'Backspace']);
    expect(row(0)).toBe('AB');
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

  it('keeps the letters that were waiting when another cell takes the focus', async () => {
    await openWaiting();
    press([...'ABCD']);
    act(() => cell(1, 3).focus());
    expect(document.activeElement).toBe(cell(1, 3));
    press(['F']);
    expect([row(0), row(1)]).toEqual(['ABC', 'DF']);
  });

  it('keeps waiting while a capital is being typed', async () => {
    const { answer } = await openWaiting();
    press([...'ABC', 'Shift', 'D']);
    await answer(true);
    expect([row(0), row(1)]).toEqual(['ABC', 'D']);
  });

  it('holds the letters of a phone keyboard that only sends input events', async () => {
    const { answer } = await openWaiting();
    const input = (value: string, init: InputEventInit) => {
      const target = document.activeElement as HTMLInputElement;
      target.value = value;
      fireEvent(target, new InputEvent('input', { bubbles: true, ...init }));
    };
    for (const data of 'ABCD') input(data, { data, inputType: 'insertText' });
    expect(row(0)).toBe('ABC');
    await answer(true);
    expect([row(0), row(1)]).toEqual(['ABC', 'D']);
  });

  it('lets such a keyboard erase at once', async () => {
    await openWaiting();
    press([...'ABCD']);
    const target = document.activeElement as HTMLInputElement;
    target.value = '';
    fireEvent(target, new InputEvent('input', { bubbles: true, inputType: 'deleteContentBackward' }));
    expect([row(0), row(1)]).toEqual(['ABC', '']);
  });

  it('writes every letter at once on a grid that confirms nothing', async () => {
    await openWaiting({ confirmWords: false });
    press([...'ABCD']);
    expect(row(0)).toBe('ABD');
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

  it('takes the next letters in the next word at once', async () => {
    await open({ confirmWords: true });
    type(0, 'ABC');
    await waitFor(() => expect(lockedCount()).toBe(3));
    for (const letter of 'DE') fireEvent.keyDown(document.activeElement!, { key: letter });
    expect([cell(1, 1).value, cell(1, 2).value]).toEqual(['D', 'E']);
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
    type(0, 'X', 1);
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
