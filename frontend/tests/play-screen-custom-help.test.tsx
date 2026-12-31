import { act, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { CustomPuzzleError, type CustomPuzzles, type GridSolution, type PuzzleSolver } from '@/application';
import type { Puzzle } from '@/domain';
import { choose, focusCell, letters, openPast, press, puzzle, sheet, show, solution } from './fixtures/pastDaily';

const PLAYER = { userId: 'u', displayName: 'Mésange 12', capabilities: [] };
const signedOut = async () => { throw new CustomPuzzleError('signed-out', 'HTTP 401'); };

async function openCustom(answer: () => Promise<GridSolution | null> = async () => solution, player: object | null = PLAYER, session: { readonly whoami?: () => Promise<object | null>; readonly lastName?: string } = {}) {
  const fetchSolution = vi.fn(answer);
  const verify = vi.fn();
  const view = await openPast({
    player,
    ...session,
    date: undefined,
    puzzle: { ...puzzle, custom: { confirmWords: false }, secondsUntilNextVerify: 900 } as Puzzle,
    customPuzzles: { fetchSolution } as unknown as CustomPuzzles,
    puzzleSolver: { verify, validate: async () => ({ solved: true }) } as unknown as PuzzleSolver,
  });
  return { ...view, fetchOwn: fetchSolution, verify };
}

describe('PlayScreen, help on a custom grid (ADR-0128)', () => {
  it('reveals a letter from its own solution, asked for on the first press only, and ends in a bud', async () => {
    const { fetchOwn, fetchSolution } = await openCustom();
    await screen.findByRole('button', { name: 'Révéler' });
    expect(fetchOwn).not.toHaveBeenCalled();

    focusCell(1);
    await choose('Une lettre');
    await waitFor(() => expect(letters()[1]).toEqual(['Ligne 1, colonne 3, lettre révélée', 'R']));
    // Within reach only once the choice has closed.
    fireEvent.click(await screen.findByRole('button', { name: 'Révéler une lettre' }));

    expect(await screen.findByRole('heading', { name: 'Ta grille est en bourgeon' })).toBeInTheDocument();
    expect(fetchOwn.mock.calls).toEqual([['grid-1']]);
    expect(fetchSolution).not.toHaveBeenCalled();
  });

  it('shows the whole solution and gives the grid back', async () => {
    await openCustom();
    await show();
    expect(letters().map(([, letter]) => letter)).toEqual(['O', 'R', 'S']);
    press('Revenir à ma grille');
    expect(letters().map(([, letter]) => letter)).toEqual(['O', 'X', '']);
  });

  it('checks with the same solution, without the wait of the server', async () => {
    const { fetchOwn, verify, lock } = await openCustom();
    fireEvent.click(await screen.findByRole('button', { name: 'Vérifier' }));
    await waitFor(() => expect(lock).toHaveBeenCalledWith('grid-1', 0, 1));
    expect(fetchOwn).toHaveBeenCalledTimes(1);
    expect(verify).not.toHaveBeenCalled();
  });

  it.each(['Vérifier', 'Révéler'])('asks a guest to sign in from « %s », and asks nothing of the server', async (name) => {
    const { fetchOwn } = await openCustom(undefined, null);
    fireEvent.click(await screen.findByRole('button', { name }));
    expect(await sheet('Connecte-toi pour avoir de l’aide')).not.toHaveTextContent('demain');
    expect(fetchOwn).not.toHaveBeenCalled();
  });

  it('still helps the owner while nobody can tell who is there', async () => {
    const whoami = vi.fn(async () => { throw new Error('offline'); });
    await openCustom(undefined, null, { whoami, lastName: 'Mésange 12' });
    await act(async () => {});
    expect(whoami).toHaveBeenCalled();
    await choose('Ce mot');
    await waitFor(() => expect(letters()[1]![1]).toBe('R'));
  });

  it('keeps giving the letters it already has once the session is over', async () => {
    let answer: (player: null) => void = () => {};
    const { fetchOwn } = await openCustom(undefined, null, { whoami: () => new Promise((done) => { answer = done; }) });
    focusCell(1);
    await choose('Une lettre');
    await waitFor(() => expect(letters()[1]![1]).toBe('R'));
    await act(async () => answer(null));
    press('Révéler une lettre');
    await waitFor(() => expect(letters()[2]![1]).toBe('S'));
    expect(fetchOwn).toHaveBeenCalledOnce();
  });

  it('asks to sign in again when the session has ended', async () => {
    const { unmount } = await openCustom(signedOut);
    await choose('Ce mot');
    await sheet('Connecte-toi pour avoir de l’aide');
    unmount();
    await openCustom(signedOut);
    fireEvent.click(await screen.findByRole('button', { name: 'Vérifier' }));
    await sheet('Connecte-toi pour avoir de l’aide');
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('says the same from « Vérifier », and checks nothing', async () => {
    const { verify, lock } = await openCustom(async () => null);
    fireEvent.click(await screen.findByRole('button', { name: 'Vérifier' }));
    await sheet('Cette grille est celle d’un autre compte');
    expect(verify).not.toHaveBeenCalled();
    expect(lock).not.toHaveBeenCalled();
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('says whose help it is on the grid of another account', async () => {
    await openCustom(async () => null);
    await choose('Une lettre');
    const refusal = await sheet('Cette grille est celle d’un autre compte');
    press('Continuer ma grille', within(refusal));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(letters()[1]![1]).toBe('X');
  });
});
