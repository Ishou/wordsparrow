import { act, fireEvent, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { AuthoredEntry } from '@/domain';
import { localStorageAuthored as drafts } from '@/infrastructure/session/localStorageAuthored';
import { entries, open, PLAYER } from './fixtures/authoredSite';

const LEA = { word: 'Léa', clue: 'La fêtée' };
const BLANK = { word: '', clue: '' };
const kept = () => drafts.load(PLAYER.userId);
const press = async (name: string) => fireEvent.click(await screen.findByRole('button', { name }));
async function redo(draft?: { readonly entries: readonly AuthoredEntry[]; readonly open: AuthoredEntry }) {
  if (draft) drafts.save(PLAYER.userId, draft);
  const router = await open('/mes-grilles/mine');
  await press('Reprendre mes mots');
  return () => waitFor(() => expect(router.state.location.pathname).toBe('/creer'));
}

beforeEach(() => drafts.clear());

it.each([['there is no draft', undefined], ['it is empty', { entries: [], open: BLANK }], ['it holds the same words', { entries: [], open: { word: 'Ré ', clue: 'Une note' } }]])('starts again from the words of a grid at once when %s', async (_when, draft) => {
  const leaves = await redo(draft);
  await leaves();
  expect(kept()).toEqual({ entries, open: BLANK });
});

it('asks before it replaces the words of another grid', async () => {
  const leaves = await redo({ entries: [LEA], open: { word: 'Ju', clue: '' } });
  expect(await screen.findByRole('alertdialog', { name: 'Remplacer tes mots en cours ?' })).toHaveTextContent('Dans « Compose ta grille », il y a déjà 2 mots : ils seront remplacés.');
  expect(kept()?.entries).toEqual([LEA]);
  await press('Remplacer');
  await leaves();
  expect(kept()).toEqual({ entries, open: BLANK });
});

it('goes back to the words being written, even a single one just started', async () => {
  const started = { entries: [], open: { word: 'Ju', clue: '' } };
  const leaves = await redo(started);
  expect(await screen.findByRole('alertdialog')).toHaveTextContent('Dans « Compose ta grille », il y a déjà un mot : il sera remplacé.');
  await press('Garder mes mots en cours');
  await leaves();
  expect(kept()).toEqual(started);
});

it.each([['only a definition was changed', { entries: [{ word: 'Ré', clue: 'Après do' }], open: BLANK }], ['only a definition was written', { entries: [], open: { word: '', clue: 'Une note' } }]])('asks as well when %s', async (_when, draft) => {
  await redo(draft);
  expect(await screen.findByRole('alertdialog')).toBeInTheDocument();
  expect(kept()).toEqual(draft);
});

it('keeps the words being written when the question is closed', async () => {
  const draft = { entries: [LEA], open: BLANK };
  await redo(draft);
  fireEvent.keyDown(await screen.findByRole('alertdialog'), { key: 'Escape' });
  await waitFor(() => expect(screen.queryByRole('alertdialog')).toBeNull());
  expect(kept()).toEqual(draft);
});

describe('when the session is not known', () => {
  /** The tab comes back to the front, long enough after for the session to be checked again. */
  async function checkedAgain(answer: () => Promise<unknown>) {
    const whoami = vi.fn().mockResolvedValueOnce(PLAYER).mockImplementation(answer);
    const router = await open('/mes-grilles/mine', {}, whoami, 'Camille');
    await screen.findByRole('button', { name: 'Reprendre mes mots' });
    vi.spyOn(Date, 'now').mockReturnValue(Date.now() + 600_000);
    await act(async () => void document.dispatchEvent(new Event('visibilitychange')));
    expect(whoami).toHaveBeenCalledTimes(2);
    await press('Reprendre mes mots');
    return router;
  }
  afterEach(() => vi.restoreAllMocks());

  it('asks to sign in once it is over, and saves nothing', async () => {
    await checkedAgain(async () => null);
    expect(await screen.findByRole('dialog', { name: 'Reconnecte-toi' })).toBeInTheDocument();
    expect(kept()).toBeUndefined();
  });

  it('goes on with the player seen last when it could not be checked', async () => {
    const router = await checkedAgain(() => Promise.reject(new Error('offline')));
    await waitFor(() => expect(router.state.location.pathname).toBe('/creer'));
    expect(kept()).toEqual({ entries, open: BLANK });
  });

  it('says so when no player was seen, and checks again', async () => {
    const router = await open('/mes-grilles/mine', {}, vi.fn().mockRejectedValueOnce(new Error('offline')).mockResolvedValue(PLAYER), 'Camille');
    await press('Reprendre mes mots');
    expect(await screen.findByText('Impossible de vérifier ton compte. Réessaie.')).toBeInTheDocument();
    expect(router.state.location.pathname).toBe('/mes-grilles/mine');
    await press('Reprendre mes mots');
    await waitFor(() => expect(kept()).toEqual({ entries, open: BLANK }));
  });
});
