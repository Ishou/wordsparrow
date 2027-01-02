import { act, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { NOOP_ANALYTICS } from '@/application/analytics';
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

describe('the name of a grid a player made', () => {
  const field = () => screen.findByRole('textbox', { name: 'Le nom de ta grille' });
  const named = { ...puzzle, authored: { authorName: 'Camille', name: 'Pour Léa' } };
  async function write(text: string) {
    const input = await field();
    fireEvent.change(input, { target: { value: text } });
    fireEvent.submit(input.closest('form')!);
  }

  it('shows as the server keeps it, and leaves the focus where it was given', async () => {
    const rename = vi.fn(async () => 'Pour Léa');
    await open('/mes-grilles/mine', { rename });
    const give = await button('Donner un nom');
    act(() => give.focus());
    fireEvent.click(give);
    await write(' Pour  Léa ');
    expect(await screen.findByRole('heading', { name: 'Pour Léa' })).toBeInTheDocument();
    expect(rename).toHaveBeenCalledExactlyOnceWith('mine', ' Pour  Léa ');
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    await waitFor(() => expect(screen.getByRole('button', { name: 'Changer le nom' })).toHaveFocus());
  });

  it.each([['yes', named], ['no', puzzle]])('is only counted as there or not when the link is sent: %s', async (there, grid) => {
    vi.stubGlobal('navigator', Object.create(navigator, { clipboard: { value: { writeText: async () => {} } } }));
    const trackEvent = vi.fn();
    await open('/mes-grilles/mine', { open: async () => grid }, undefined, null, { ...NOOP_ANALYTICS, trackEvent });
    fireEvent.click(await button('Copier le lien'));
    await waitFor(() => expect(trackEvent.mock.calls.map(([, action, name]) => [action, name])).toEqual([['authored_sent:v1', ''], ['authored_sent:v2', `named=${there}`]]));
  });

  it('goes away when it is emptied', async () => {
    await open('/mes-grilles/mine', { open: async () => named, rename: async () => undefined });
    expect(await screen.findByRole('heading', { name: 'Pour Léa' })).toBeInTheDocument();
    fireEvent.click(await button('Changer le nom'));
    expect(await field()).toHaveValue('Pour Léa');
    await write('');
    expect(await screen.findByRole('heading', { name: 'Ta grille est prête' })).toBeInTheDocument();
  });

  it('asks nothing when it has not changed', async () => {
    const rename = vi.fn();
    await open('/mes-grilles/mine', { open: async () => named, rename });
    fireEvent.click(await button('Changer le nom'));
    await write('Pour Léa ');
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(rename).not.toHaveBeenCalled();
  });

  it('is not sent when it is too long', async () => {
    const rename = vi.fn();
    await open('/mes-grilles/mine', { rename });
    fireEvent.click(await button('Donner un nom'));
    await write('🎂'.repeat(41));
    expect(await screen.findByRole('alert')).toHaveTextContent('Un nom fait au plus 40 caractères.');
    expect(await field()).toHaveAccessibleDescription('Un nom fait au plus 40 caractères.');
    expect(rename).not.toHaveBeenCalled();
  });

  it.each([['failed', 'Le nom n’a pas pu être enregistré. Réessaie.'], ['gone', 'Elle a peut-être été supprimée.']] as const)('stays in its field when it is not kept: %s', async (kind, said) => {
    await open('/mes-grilles/mine', { rename: refuse(kind) });
    fireEvent.click(await button('Donner un nom'));
    await write('Pour Léa');
    expect(await screen.findByRole('alert')).toHaveTextContent(said);
    expect(await field()).toHaveValue('Pour Léa');
    expect(screen.queryByRole('heading', { name: 'Pour Léa' })).toBeNull();
  });

  it('asks a player whose session is over to sign in first', async () => {
    const whoami = vi.fn().mockResolvedValue(null);
    await open('/mes-grilles/mine', {}, whoami);
    fireEvent.click(await button('Donner un nom'));
    expect(await screen.findByRole('dialog', { name: 'Reconnecte-toi' })).toBeInTheDocument();
  });
});

describe('the author’s letters in the drawing of their grid', () => {
  const twice: Puzzle = { ...puzzle, height: 2, cells: [...puzzle.cells, ...puzzle.cells.map((cell) => ({ ...cell, position: { ...cell.position, row: 1 } }))] };

  it('stand where the clue leads', () => {
    expect(ownLetters(puzzle, entries)).toEqual([{ row: 0, column: 1, letter: 'R' }, { row: 0, column: 2, letter: 'E' }]);
  });

  it('are left out when a word of the site has the same clue and the same length', () => {
    expect(ownLetters(twice, entries)).toEqual([]);
  });
});
