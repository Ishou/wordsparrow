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

  it('calls a grid by its name, and by its words without one', async () => {
    await open('/mes-grilles', { list: async () => [{ ...summary, id: 'named', name: 'Pour Léa' }, summary] });
    expect(await screen.findByRole('link', { name: /^Pour Léa/ })).not.toHaveTextContent('Ré');
    expect(screen.getByRole('link', { name: /^Ré/ })).toBeInTheDocument();
  });

  it('asks again when the list did not answer', async () => {
    await open('/mes-grilles', { list: vi.fn().mockImplementationOnce(refuse('failed')).mockResolvedValue([summary]) });
    fireEvent.click(await button('Réessayer'));
    expect(await screen.findByRole('link', { name: /Ré/ })).toBeInTheDocument();
  });
});

const JUDO = { ...summary, id: 'old-judo', entries: [{ word: 'Judo', clue: 'x' }] };

describe('the list opened while a grid is being made', () => {
  async function making(before: readonly AuthoredPuzzleSummary[]) {
    let end!: { answer: (made: typeof puzzle) => void; refuse: (error: Error) => void };
    let grids = before;
    let answers = true;
    const create = () => new Promise<typeof puzzle>((answer, refuse) => { end = { answer, refuse }; });
    const router = await open('/mes-grilles', { create, latest: async () => before, list: async () => (answers ? grids : refuse('failed')()) });
    const mine = router.options.context.authoredMakings!(PLAYER.userId);
    await waitFor(() => expect(screen.queryByText('Aucune grille pour l’instant') ?? screen.queryByRole('link', { name: /Judo/ })).not.toBeNull());
    act(() => mine.start(entries));
    const visit = async () => {
      await act(() => router.navigate({ to: '/reglages' }));
      await act(() => router.navigate({ to: '/mes-grilles' }));
      await screen.findByRole('heading', { name: 'Tes grilles' });
      await waitFor(() => expect(rows()).not.toHaveLength(0));
    };
    return { mine, router, visit, there: () => { grids = [summary, ...before]; }, cut: () => { answers = false; }, back: () => { answers = true; }, done: () => act(async () => { grids = [summary, ...before]; end.answer(puzzle); }), failed: () => act(async () => end.refuse(new AuthoredPuzzleError('busy', 'x'))) };
  }
  const rows = () => screen.queryAllByRole('listitem').map(({ textContent }) => textContent);

  it('shows it first, then the grid in its place', async () => {
    const { mine, done } = await making([JUDO]);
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

  it('never shows it twice when the list holds it already', async () => {
    const { visit, there, done } = await making([JUDO]);
    there();
    await visit();
    expect(rows()).toEqual([expect.stringMatching(/^RéMardi/), expect.stringMatching(/^Judo/)]);
    await done();
    expect(rows()).toEqual([expect.stringMatching(/^RéMardi/), expect.stringMatching(/^Judo/)]);
  });

  it('is not taken for an earlier grid of the same words', async () => {
    const { visit } = await making([{ ...summary, id: 'old' }, JUDO]);
    await visit();
    expect(rows()).toEqual([expect.stringMatching(/^RéTa grille se prépare$/), expect.stringMatching(/^RéMardi/), expect.stringMatching(/^Judo/)]);
  });

  it('keeps the rows, and leads to the new grid, when the list cannot be read again', async () => {
    const { mine, visit, cut, back, done } = await making([JUDO]);
    cut();
    await done();
    expect(rows()).toEqual([expect.stringMatching(/^Réà l'instant, 3 × 1$/), expect.stringMatching(/^Judo/)]);
    expect(screen.getByRole('link', { name: /^Ré/ })).toHaveAttribute('href', '/mes-grilles/mine');
    expect(screen.queryByRole('button', { name: 'Réessayer' })).toBeNull();
    back();
    await visit();
    expect(rows()).toHaveLength(2);
    expect(mine.state().made).toBeUndefined();
  });

  it.each([['straight to writing another one', []], ['by way of the grid', ['/mes-grilles/mine']]])('has said that it is made once its row is left, %s', async (_how, by) => {
    const { mine, router, cut, done } = await making([JUDO]);
    cut();
    await done();
    expect(rows()).toHaveLength(2);
    expect(mine.state().made).toBeDefined();
    for (const to of [...by, '/creer']) await act(() => router.navigate({ to }));
    expect(mine.state().made).toBeUndefined();
    expect(router.state.location.pathname).toBe('/creer');
  });

  it('keeps the rows when it could not be made and the list cannot be read again', async () => {
    const { cut, failed } = await making([JUDO]);
    cut();
    await failed();
    expect(rows()).toEqual([expect.stringMatching(/^Ta grille n’a pas pu se faire/), expect.stringMatching(/^Judo/)]);
  });
});
