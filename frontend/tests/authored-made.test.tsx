import { act, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { Puzzle } from '@/domain';
import { ownLetters } from '@/ui/authored/ownLetters';
import { entries, open, puzzle, refuse, summary } from './fixtures/authoredSite';

const button = (name: string) => screen.findByRole('button', { name });

afterEach(() => vi.unstubAllGlobals());

describe('the page of a grid a player made', () => {
  it('is for its author', async () => {
    await open('/mes-grilles/mine');
    expect(await screen.findByRole('heading', { name: 'Ta grille est prête' })).toBeInTheDocument();
    await waitFor(() => expect(document.title).toBe('Ta grille est prête | WordSparrow'));
  });

  it.each([['another player', async () => []], ['a guest', refuse('signed-out')]])('leads %s to the grid itself', async (_who, list) => {
    const router = await open('/mes-grilles/mine', { list });
    expect(await screen.findByRole('heading', { name: 'Camille t’a fait une grille' })).toBeInTheDocument();
    expect(router.state.location.pathname).toBe('/pour-toi/mine');
  });

  it('does not guess whose it is when the list does not answer', async () => {
    await open('/mes-grilles/mine', { list: vi.fn().mockImplementationOnce(refuse('failed')).mockResolvedValue([summary]) });
    fireEvent.click(await button('Réessayer'));
    expect(await screen.findByRole('heading', { name: 'Ta grille est prête' })).toBeInTheDocument();
  });

  it('never says that a grid already made is being made', async () => {
    await open('/mes-grilles/mine', { open: () => new Promise(() => {}) });
    expect(await screen.findByText('Chargement…')).toBeInTheDocument();
    expect(screen.queryByText('Ta grille se prépare')).toBeNull();
  });

  it('says when the link could not be copied', async () => {
    vi.stubGlobal('navigator', Object.create(navigator, { clipboard: { value: { writeText: () => Promise.reject(new Error('refused')) } } }));
    await open('/mes-grilles/mine');
    fireEvent.click(await button('Copier le lien'));
    expect(await screen.findByText('Impossible de copier le lien.')).toBeInTheDocument();
  });

  it('takes a grid already deleted for deleted, and leaves the focus on the list', async () => {
    const router = await open('/mes-grilles/mine', { remove: refuse('gone') });
    fireEvent.click(await button('Supprimer'));
    fireEvent.click(within(await screen.findByRole('alertdialog')).getByRole('button', { name: 'Supprimer' }));
    await waitFor(() => expect(router.state.location.pathname).toBe('/mes-grilles'));
    await waitFor(() => expect(screen.getByRole('main')).toHaveFocus());
  });

  it('keeps the focus while a deletion is sent and once it has failed', async () => {
    let fail: () => void = () => {};
    const remove = vi.fn(() => new Promise<void>((_, reject) => { fail = (): void => reject(new Error('offline')); }));
    await open('/mes-grilles/mine', { remove });
    fireEvent.click(await button('Supprimer'));
    const confirm = within(await screen.findByRole('alertdialog')).getByRole('button', { name: 'Supprimer' });
    act(() => confirm.focus());
    fireEvent.click(confirm);
    fireEvent.click(confirm);
    expect(confirm).toBeEnabled();
    expect(confirm).toHaveAttribute('aria-disabled', 'true');
    act(() => fail());
    expect(await screen.findByRole('alert')).toBeInTheDocument();
    expect(confirm).toHaveFocus();
    expect(remove).toHaveBeenCalledOnce();
  });
});

describe('the author’s letters in the drawing of their grid', () => {
  const twice: Puzzle = { ...puzzle, height: 2, cells: [...puzzle.cells, ...puzzle.cells.map((cell) => ({ ...cell, position: { ...cell.position, row: 1 } }))] };

  it('stand where the clue leads', () => {
    expect(ownLetters(puzzle, entries).letters).toEqual([{ row: 0, column: 1, letter: 'R' }, { row: 0, column: 2, letter: 'E' }]);
  });

  it('are left out when a word of the site has the same clue and the same length', () => {
    expect(ownLetters(twice, entries).letters).toEqual([]);
  });
});
