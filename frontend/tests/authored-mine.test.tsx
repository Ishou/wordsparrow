import { act, fireEvent, screen, waitFor } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { AuthoredPuzzleError, type AuthoredPuzzleSummary } from '@/application';
import { entries, open, PLAYER, puzzle, refuse, summary } from './fixtures/authoredSite';

const button = (name: string) => screen.findByRole('button', { name });

describe('the list of the grids a player made', () => {
  it.each([['a guest', null], ['a session that ended', PLAYER]])('offers to sign in to %s', async (_who, player) => {
    await open('/mes-grilles', { list: refuse('signed-out') }, async () => player);
    fireEvent.click(await button('Se connecter'));
    expect(await screen.findByRole('dialog', { name: 'Connecte-toi pour voir tes grilles' })).toBeInTheDocument();
    expect(screen.queryByText('Aucune grille pour l’instant')).toBeNull();
    await waitFor(() => expect(document.title).toBe('Tes grilles | WordSparrow'));
  });

  it('asks again when the session could not be checked', async () => {
    await open('/mes-grilles', {}, vi.fn().mockRejectedValueOnce(new Error('offline')).mockResolvedValue(PLAYER), 'Camille');
    fireEvent.click(await button('Réessayer'));
    expect(await screen.findByRole('link', { name: /Ré/ })).toBeInTheDocument();
  });

  it('asks again when the list did not answer', async () => {
    await open('/mes-grilles', { list: vi.fn().mockImplementationOnce(refuse('failed')).mockResolvedValue([summary]) });
    fireEvent.click(await button('Réessayer'));
    expect(await screen.findByRole('link', { name: /Ré/ })).toBeInTheDocument();
  });
});

describe('the list opened while a grid is being made', () => {
  async function making(before: readonly AuthoredPuzzleSummary[]) {
    let end!: { answer: (made: typeof puzzle) => void; refuse: (error: Error) => void };
    let grids = before;
    const create = () => new Promise<typeof puzzle>((answer, refuse) => { end = { answer, refuse }; });
    const router = await open('/mes-grilles', { create, list: async () => grids });
    const mine = router.options.context.authoredMakings!(PLAYER.userId);
    await waitFor(() => expect(screen.queryByText('Aucune grille pour l’instant') ?? screen.queryByRole('link', { name: /Judo/ })).not.toBeNull());
    act(() => mine.start(entries));
    return { mine, done: () => act(async () => { grids = [summary, ...before]; end.answer(puzzle); }), failed: () => act(async () => end.refuse(new AuthoredPuzzleError('busy', 'x'))) };
  }
  const rows = () => screen.queryAllByRole('listitem').map(({ textContent }) => textContent);

  it('shows it first, then the grid in its place', async () => {
    const { mine, done } = await making([{ ...summary, id: 'old', entries: [{ word: 'Judo', clue: 'x' }] }]);
    expect(rows()).toEqual([expect.stringMatching(/^RéTa grille se prépare$/), expect.stringMatching(/^Judo/)]);
    const seen: number[] = [];
    const watch = new MutationObserver(() => seen.push(rows().length));
    watch.observe(document.body, { childList: true, subtree: true });
    await done();
    expect(await screen.findByRole('link', { name: /Ré/ })).toBeInTheDocument();
    watch.disconnect();
    expect(rows()).toHaveLength(2);
    expect(new Set(seen)).toEqual(new Set([2]));
    expect(screen.queryByText('Ta grille se prépare')).toBeNull();
    expect(mine.state().made).toBeUndefined();
  });

  it('never says that there is none meanwhile', async () => {
    const { done } = await making([]);
    expect(screen.queryByText('Aucune grille pour l’instant')).toBeNull();
    expect(screen.getByRole('status')).toHaveTextContent('Ta grille se prépare');
    await done();
    expect(await screen.findByRole('link', { name: /Ré/ })).toBeInTheDocument();
  });

  it('says when it could not be made, and leaves the reason to the page of the words', async () => {
    const { mine, failed } = await making([]);
    await failed();
    expect(screen.getByRole('status')).toHaveTextContent('Ta grille n’a pas pu se faireTes mots sont gardés.');
    expect(mine.state().failure).toBe('busy');
  });
});
