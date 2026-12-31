import { act, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { CustomPuzzles, GridSolution, PuzzleRepository, PuzzleSolver } from '@/application';
import type { Puzzle } from '@/domain';
import { expectAxeClean } from '@/test/a11y';
import { openPast, puzzle, solution, PAST, press, sheet, letters, choose, show, focusCell } from './fixtures/pastDaily';

describe('PlayScreen, the solution of a past daily (ADR-0135)', () => {
  it('asks a second time before any letter is requested', async () => {
    const { fetchSolution } = await openPast();
    await choose('Toute la grille');
    const asked = await sheet('Voir la solution ?');
    expect(fetchSolution).not.toHaveBeenCalled();

    press('Continuer ma grille', within(asked));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(fetchSolution).not.toHaveBeenCalled();
    expect(letters()[1]).toEqual(['Ligne 1, colonne 3', 'X']);
  });

  it('keeps the right letters of the player and tells the others apart, without colour too', async () => {
    const { container, fetchSolution } = await openPast();
    await show();

    expect(fetchSolution).toHaveBeenCalledExactlyOnceWith(PAST);
    expect(letters()).toEqual([['Ligne 1, colonne 2', 'O'], ['Ligne 1, colonne 3, lettre révélée', 'R'], ['Ligne 1, colonne 4, lettre révélée', 'S']]);
    expect(container.querySelectorAll('[data-given]')).toHaveLength(3);
    expect(await screen.findByText('2 lettres de la solution', undefined, { timeout: 5000 })).toHaveAttribute('aria-live');
    await expectAxeClean(container);
  });

  it('writes, locks, checks and finishes nothing, whatever is typed, and gives the grid back as it was', async () => {
    const { save, lock, validate, trackEvent } = await openPast();
    await show();
    const cell = screen.getAllByRole('textbox')[1]!;
    act(() => cell.focus());
    fireEvent.keyDown(cell, { key: 'Z' });
    fireEvent.keyDown(cell, { key: 'Backspace' });
    expect(letters()[1]![1]).toBe('R');

    press('Revenir à ma grille');
    expect(letters()).toEqual([['Ligne 1, colonne 2', 'O'], ['Ligne 1, colonne 3', 'X'], ['Ligne 1, colonne 4', '']]);
    expect(save).not.toHaveBeenCalled();
    expect(lock).not.toHaveBeenCalled();
    expect(validate).not.toHaveBeenCalled();
    expect(trackEvent.mock.calls).toEqual([['frontend', 'solution_viewed:v1', 'gridSize=4x1;part=grid', undefined]]);
  });

  it('offers today’s grid beside the solution, as a finished grid does', async () => {
    const summary = (id: string, date: string) => ({ id, date, gridNumber: 1, difficulty: null, totalLetterCells: 3 });
    const today = new Date().toISOString().slice(0, 10);
    const { container, router } = await openPast({ puzzleRepository: { listDailySummaries: async () => ({ items: [summary('grid-today', today), summary('grid-1', PAST)], hasMore: false }) } as unknown as PuzzleRepository });
    expect(screen.queryByRole('link', { name: 'Jouer la grille du jour' })).toBeNull();
    await show();
    const link = await screen.findByRole('link', { name: 'Jouer la grille du jour' });
    expect(link).toHaveAttribute('href', '/play');
    await expectAxeClean(container);
    // The second tap of a double tap on « Voir la solution » lands here.
    fireEvent.click(link, { detail: 2 });
    await act(async () => {});
    expect(router.state.location.pathname).toBe('/');
    press('Revenir à ma grille');
    expect(screen.queryByRole('link', { name: 'Jouer la grille du jour' })).toBeNull();
  });

  it('never lights « Suivante » while it is read, and lights it again on the grid of the player', async () => {
    const below = puzzle.cells.map((cell) => ({ ...cell, position: { row: 1, col: cell.position.col } }));
    const answer = { ...solution, cells: [...solution.cells, ...solution.cells.map((cell) => ({ ...cell, row: 1 }))] };
    await openPast({ puzzle: { ...puzzle, height: 2, cells: [...puzzle.cells, ...below] } as Puzzle, answer: async () => answer });
    const lit = () => screen.queryByRole('button', { name: 'Définition suivante à remplir' });
    const cell = screen.getAllByRole('textbox')[2]!;
    act(() => cell.focus());
    fireEvent.keyDown(cell, { key: 'S' });
    expect(lit()).not.toBeNull();
    await show();
    expect(lit()).toBeNull();
    press('Revenir à ma grille');
    expect(lit()).not.toBeNull();
  });

  it('leads nowhere else from the solution of a custom grid', async () => {
    await openPast({ player: { userId: 'u1', capabilities: [] }, puzzle: { ...puzzle, custom: { confirmWords: false } }, customPuzzles: { fetchSolution: async () => solution } as unknown as CustomPuzzles });
    await show();
    expect(screen.queryByRole('link', { name: /grille/ })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Chargement…' })).toBeNull();
  });

  it('counts once per visit, and does not count the grid as finished afterwards', async () => {
    const { trackEvent, fetchSolution } = await openPast();
    await show();
    press('Revenir à ma grille');
    await show();
    press('Revenir à ma grille');
    expect(fetchSolution).toHaveBeenCalledOnce();

    for (const [at, key] of [[1, 'R'], [2, 'S']] as const) {
      const cell = screen.getAllByRole('textbox')[at]!;
      act(() => cell.focus());
      fireEvent.keyDown(cell, { key });
    }
    await waitFor(() => expect(screen.getAllByRole('textbox', { hidden: true })[0]).toHaveAttribute('aria-readonly', 'true'));
    expect(trackEvent.mock.calls.map(([, action]) => action)).toEqual(['solution_viewed:v1', 'grid_resumed:v1']);
  });

  it.each([
    ['says to come back when the server refuses the day', async () => null, 'La solution arrive demain'],
    ['shows nothing of a grid that replaced this one', async () => ({ ...solution, puzzleId: 'grid-2' }), 'Cette grille a été remplacée'],
  ])('%s', async (_, answer, title) => {
    const { trackEvent } = await openPast({ answer });
    await choose('Une lettre');
    await sheet(title);
    expect(letters()[1]![1]).toBe('X');
    expect(trackEvent).not.toHaveBeenCalled();
  });

  it('lets the player try again after a failure', async () => {
    let offline = true;
    await openPast({ answer: async () => { if (offline) throw new Error('offline'); return solution; } });
    act(() => screen.getAllByRole('textbox')[1]!.focus());
    await choose('Une lettre');
    expect(await screen.findByRole('alert')).toHaveTextContent('La solution n’a pas pu s’afficher');
    expect(letters()[1]![1]).toBe('X');
    offline = false;
    press('Une lettre', within(await sheet()));
    await waitFor(() => expect(letters()[1]![1]).toBe('R'));
  });

  it('shows nothing when the answer comes after the player changed their mind', async () => {
    let arrive: (answer: GridSolution) => void = () => {};
    await openPast({ answer: () => new Promise((done) => { arrive = done; }) });
    await choose('Une lettre');
    press('Continuer ma grille', within(await sheet()));
    await act(async () => arrive(solution));
    expect(letters()[1]![1]).toBe('X');
  });

  it('gives nothing when the answer comes after the player left the page', async () => {
    let arrive: (answer: GridSolution) => void = () => {};
    const { unmount, store, trackEvent } = await openPast({ answer: () => new Promise((done) => { arrive = done; }) });
    await choose('Ce mot');
    unmount();
    await act(async () => arrive(solution));
    expect(store.load('grid-1').map(({ letter }) => letter)).toEqual(['O', 'X']);
    expect(store.isHelped?.('grid-1')).toBe(false);
    expect(trackEvent).not.toHaveBeenCalled();
  });

  it.each([['a guest', null], ['a signed-in player', { userId: 'u', displayName: 'Mésange 12', capabilities: ['hint'] }]])('keeps « Vérifier » beside it for %s', async (_, player) => {
    await openPast({ player });
    expect(await screen.findByRole('button', { name: 'Vérifier' })).toBeInTheDocument();
    expect(screen.getAllByRole('button', { name: /Révéler/ })).toHaveLength(1);
  });

  it('offers nothing on a grid made by a player', async () => {
    await openPast({ puzzle: { ...puzzle, authored: { authorName: 'Camille' } } as Puzzle });
    expect(await screen.findByRole('button', { name: 'Vérifier' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Révéler' })).toBeNull();
  });
});

describe('PlayScreen, on the day itself', () => {
  beforeEach(() => vi.useFakeTimers({ toFake: ['Date'], now: Date.parse('2026-05-04T23:59:00Z') }));
  afterEach(() => vi.useRealTimers());

  it('promises the solution where a guest is stuck, and offers it once back on the page after midnight', async () => {
    await openPast();
    fireEvent.click(await screen.findByRole('button', { name: 'Vérifier' }));
    expect(await sheet('Connecte-toi pour vérifier ta grille')).toHaveTextContent('La solution arrive demain.');
    press('Plus tard');

    vi.setSystemTime(Date.parse('2026-05-05T00:00:01Z'));
    expect(screen.queryByRole('button', { name: 'Révéler', hidden: true })).toBeNull();
    act(() => void window.dispatchEvent(new Event('focus')));
    expect(await screen.findByRole('button', { name: 'Révéler' })).toBeInTheDocument();
  });
});

describe('PlayScreen, checking a past daily (ADR-0135)', () => {
  const check = async () => fireEvent.click(await screen.findByRole('button', { name: 'Vérifier' }));

  it('compares in the browser for a guest, as often as they like, and reveals nothing', async () => {
    const verify = vi.fn();
    const { store, fetchSolution, trackEvent } = await openPast({ puzzle: { ...puzzle, secondsUntilNextVerify: 900 }, puzzleSolver: { validate: vi.fn(), verify } as unknown as PuzzleSolver });
    await check();
    expect(await screen.findByText('1 juste, 1 à revoir')).toBeInTheDocument();
    expect(store.loadLockedCells('grid-1')).toMatchObject([{ row: 0, column: 1 }]);
    expect(letters()).toEqual([['Ligne 1, colonne 2', 'O'], [expect.stringContaining('Ligne 1, colonne 3'), 'X'], ['Ligne 1, colonne 4', '']]);

    focusCell(1);
    fireEvent.keyDown(screen.getAllByRole('textbox')[1]!, { key: 'R' });
    await check();
    expect(await screen.findByText('1 juste, rien à revoir')).toBeInTheDocument();
    expect(store.loadRevealedCells?.('grid-1')).toEqual([]);
    expect(verify).not.toHaveBeenCalled();
    expect(fetchSolution).toHaveBeenCalledOnce();
    expect(trackEvent.mock.calls.map(([, action]) => action)).not.toContain('solution_viewed:v1');
  });

  it('checks as on the day itself when the clock of the device is ahead', async () => {
    const verdict = { cells: [{ row: 0, column: 1, correct: true }, { row: 0, column: 2, correct: false }], secondsUntilNextVerify: 1800 };
    let answer: () => void = () => {};
    const early = { answer: async () => null, puzzle: { ...puzzle, secondsUntilNextVerify: 0 }, puzzleSolver: { validate: vi.fn(), verify: vi.fn(() => new Promise((done) => { answer = () => done(verdict); })) } as unknown as PuzzleSolver };
    const { unmount } = await openPast(early);
    await check();
    expect(await sheet('Connecte-toi pour vérifier ta grille')).toHaveTextContent('La solution arrive demain.');
    expect(early.puzzleSolver.verify).not.toHaveBeenCalled();
    unmount();

    await openPast({ ...early, player: { userId: 'u', displayName: 'Mésange 12', capabilities: ['hint'] } });
    await check();
    await waitFor(() => expect(screen.queryByRole('button', { name: 'Révéler' })).toBeNull());
    await act(async () => answer());
    expect(await screen.findByText('1 juste, 1 à revoir')).toBeInTheDocument();
    expect(screen.getByTestId('assist-cooldown')).toHaveTextContent('Dans 30 min');
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('says so when the letters cannot be fetched, or belong to another grid', async () => {
    const { unmount } = await openPast({ answer: async () => { throw new Error('offline'); } });
    await check();
    expect(await screen.findByRole('alert')).toBeInTheDocument();
    unmount();
    await openPast({ answer: async () => ({ ...solution, puzzleId: 'grid-2' }) });
    await check();
    await sheet('Cette grille a été remplacée');
    expect(letters()[1]![1]).toBe('X');
  });
});
