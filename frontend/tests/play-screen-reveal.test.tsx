import { cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import type { GridSolution } from '@/application';
import { expectAxeClean } from '@/test/a11y';
import { createInMemorySoloEntriesStore } from './fixtures/inMemorySoloEntriesStore';
import { openPast, solution, press, sheet, letters, choose, show, largerSolution, openLarger, values, focusCell } from './fixtures/pastDaily';

describe('PlayScreen, a letter or a word of the solution (ADR-0135)', () => {
  it('writes, locks and marks the letter in hand, then gives the next one in one press', async () => {
    const { store, fetchSolution, trackEvent, container } = await openLarger();
    focusCell(2);
    await choose('Une lettre');
    await waitFor(() => expect(values()).toBe('R'));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(letters()[2]![0]).toBe('Ligne 1, colonne 4, lettre révélée');
    expect(store.loadRevealedCells?.('grid-3')).toMatchObject([{ row: 0, column: 3 }]);
    expect(store.loadLockedCells('grid-3')).toMatchObject([{ row: 0, column: 3 }]);
    expect(await screen.findByText('R, lettre 3 sur 4, révélée', undefined, { timeout: 5000 })).toHaveAttribute('aria-live');

    press('Révéler une lettre');
    expect(values()).toBe('OR');
    expect(fetchSolution).toHaveBeenCalledOnce();
    expect(trackEvent.mock.calls.filter(([, action]) => action === 'solution_viewed:v1')).toEqual([['frontend', 'solution_viewed:v1', 'gridSize=5x2;part=letter', undefined]]);
    await expectAxeClean(container);
  });

  it('writes only what is missing or wrong in the word, and leaves the other words alone', async () => {
    const { store } = await openPast();
    focusCell(0);
    await choose('Ce mot');
    await waitFor(() => expect(values()).toBe('ORS'));
    expect(store.loadRevealedCells?.('grid-1')).toMatchObject([{ row: 0, column: 2 }, { row: 0, column: 3 }]);
    cleanup();

    await openLarger();
    focusCell(5);
    await choose('Ce mot');
    await waitFor(() => expect(values()).toBe('BLE'));
  });

  it('keeps the marks when the grid is opened again', async () => {
    const store = createInMemorySoloEntriesStore();
    store.reveal?.('grid-3', [{ row: 1, column: 1, letter: 'B' }]);
    await openLarger({ store });
    expect(letters()[4]).toEqual(['Ligne 2, colonne 2, lettre révélée', 'B']);
  });

  const typeAll = (cells: GridSolution['cells'], skip = 0) => cells.slice(skip).forEach(({ letter: key }, i) => {
    focusCell(i + skip);
    fireEvent.keyDown(screen.getAllByRole('textbox')[i + skip]!, { key });
  });

  it('ends in a bud after one revealed letter, and says beforehand that it will', async () => {
    const { store, trackEvent } = await openLarger();
    focusCell(0);
    fireEvent.click(await screen.findByRole('button', { name: 'Révéler' }));
    const asked = await sheet();
    expect(asked).toHaveTextContent('Avec une aide, ta grille donne un bourgeon, pas une fleur.');
    press('Une lettre', within(asked));
    await waitFor(() => expect(values()).toBe('O'));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(store.isHelped?.('grid-3')).toBe(true);
    press('Options de la grille');
    press('Révéler un mot ou la grille', within(await screen.findByRole('dialog', { name: 'Options de la grille' })));
    expect(await sheet()).not.toHaveTextContent('bourgeon');
    press('Continuer ma grille', within(await sheet()));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());

    typeAll(largerSolution.cells, 1);
    expect(await screen.findByRole('heading', { name: 'Ta grille est en bourgeon' })).toBeInTheDocument();
    expect(trackEvent.mock.calls.map(([, action]) => action)).not.toContain('grid_finished:v1');
  });

  it('ends in a bud once the solution was seen, even copied by hand, and in flower when only checked', async () => {
    const { store } = await openPast();
    await show();
    expect(store.isHelped?.('grid-1')).toBe(true);
    press('Revenir à ma grille');
    typeAll(solution.cells);
    expect(await screen.findByRole('heading', { name: 'Ta grille est en bourgeon' })).toBeInTheDocument();
    cleanup();

    const { trackEvent } = await openLarger();
    focusCell(0);
    fireEvent.keyDown(screen.getAllByRole('textbox')[0]!, { key: 'O' });
    press('Vérifier');
    await screen.findByText('1 juste, rien à revoir');
    typeAll(largerSolution.cells, 1);
    expect(await screen.findByRole('heading', { name: 'Ta grille a fleuri' })).toBeInTheDocument();
    await waitFor(() => expect(trackEvent.mock.calls.map(([, action]) => action)).toContain('grid_finished:v1'));
  });
});
