import { act, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AuthoredPuzzleError, type AuthoredPuzzleErrorKind } from '@/application';
import type { AuthoredEntry } from '@/domain';
import { localStorageAuthored as drafts } from '@/infrastructure/session/localStorageAuthored';
import { open, PLAYER, puzzle, refuse } from './fixtures/authoredSite';

const ME = PLAYER.userId;
const words = ['Léa', 'Dragon', 'Judo', 'Médor', 'Ré'].map((word) => ({ word, clue: `def ${word}` }));
const OPEN = { word: '', clue: '' };
const unplaced = (...indexes: number[]) => () => Promise.reject(new AuthoredPuzzleError('do-not-fit', 'x', indexes));
const create = () => vi.fn<(entries: readonly AuthoredEntry[]) => Promise<typeof puzzle>>().mockResolvedValue(puzzle);
const SUBSCRIBER = { ...PLAYER, capabilities: ['grilles:generate'] };
const writer = (api: Parameters<typeof open>[1], whoami = async (): Promise<unknown> => SUBSCRIBER) => open('/creer', api, whoami);
const press = async (name: string) => fireEvent.click(await screen.findByRole('button', { name }));
const kept = () => drafts.load(ME)?.entries.map(({ word }) => word);
const sentWords = (asked: ReturnType<typeof create>) => asked.mock.calls.map(([entries]) => entries.map(({ word }) => word));
const page = (name: string) => screen.findByRole('heading', { name });
let now = Date.now();
/** The tab comes back to the front, long enough after for the session to be checked again. */
const checkSession = async () => {
  now += 600_000;
  vi.spyOn(Date, 'now').mockReturnValue(now);
  await act(async () => void document.dispatchEvent(new Event('visibilitychange')));
};

beforeEach(() => drafts.save(ME, { entries: words, open: OPEN }));
afterEach(() => vi.restoreAllMocks());

describe('until the session is known', () => {
  it('already has its title, and the place of its two cards', async () => {
    await open('/creer', {}, () => new Promise(() => {}), 'Camille');
    expect(await page('Compose ta grille')).toBeInTheDocument();
    expect(screen.getByRole('status', { name: 'Chargement…' })).toHaveAttribute('aria-busy', 'true');
  });

  it('shows the offer at once to a guest this browser remembers', async () => {
    await writer({}, () => new Promise(() => {}));
    expect(await screen.findByRole('link', { name: /Voir l’abonnement/ })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'J’ai déjà un compte' })).toBeInTheDocument();
  });
});

describe('making a grid from one’s own words', () => {
  it('goes to the grid at once, and empties the draft', async () => {
    const load = vi.fn();
    const router = await writer({ create: create(), open: load });
    await press('Créer ma grille');
    expect(await screen.findByRole('heading', { name: 'Ta grille est prête' })).toBeInTheDocument();
    expect(router.state.location.pathname).toBe('/mes-grilles/mine');
    expect(load).not.toHaveBeenCalled();
    expect(kept()).toBeUndefined();
  });

  it('keeps what another tab wrote meanwhile', async () => {
    await writer({ create: async () => { drafts.save(ME, { entries: words.slice(0, 1), open: OPEN }); return puzzle; } });
    await press('Créer ma grille');
    await screen.findByRole('heading', { name: 'Ta grille est prête' });
    expect(kept()).toEqual(['Léa']);
  });

  it('keeps every word until there is a grid without some of them', async () => {
    const asked = create().mockImplementationOnce(unplaced(3)).mockImplementationOnce(unplaced(0)).mockImplementationOnce(refuse('busy'));
    await writer({ create: asked });
    await press('Créer ma grille');
    await press('Essayer sans ce mot');
    expect(await screen.findByRole('dialog', { name: '2 mots n’ont pas trouvé leur place' })).toBeInTheDocument();
    expect(kept()).toHaveLength(5);
    await press('Réessayer avec tous');
    expect(await screen.findByRole('alert')).toHaveTextContent('Beaucoup de grilles');
    await press('Réessayer');
    await screen.findByRole('heading', { name: 'Ta grille est prête' });
    expect(sentWords(asked)).toEqual([['Léa', 'Dragon', 'Judo', 'Médor', 'Ré'], ['Léa', 'Dragon', 'Judo', 'Ré'], ['Léa', 'Dragon', 'Judo', 'Médor', 'Ré'], ['Léa', 'Dragon', 'Judo', 'Médor', 'Ré']]);
    expect(kept()).toBeUndefined();
  });

  it.each<[AuthoredPuzzleErrorKind]>([['gone'], ['do-not-fit'], ['refused'], ['failed']])('always says something: %s', async (kind) => {
    await writer({ create: refuse(kind) });
    await press('Créer ma grille');
    expect(await screen.findByRole('alert')).toHaveTextContent('La grille n’a pas pu se faire. Tes mots sont gardés, réessaie.');
  });

  it('offers this feature, not another one, when the subscription ended', async () => {
    await writer({ create: refuse('subscription-required') });
    await press('Créer ma grille');
    expect(within(await screen.findByRole('dialog', { name: 'Compose ta grille' })).getByText(/^Des grilles avec tes mots, à envoyer par lien/)).toBeInTheDocument();
  });
});

describe('a session that changes while someone writes', () => {
  const session = async (next: () => Promise<unknown>, api: Parameters<typeof open>[1] = {}) => {
    const whoami = vi.fn().mockResolvedValueOnce(SUBSCRIBER).mockImplementation(next);
    const router = await open('/creer', api, whoami, 'Camille');
    await page('Compose ta grille');
    return { router, whoami };
  };

  it('keeps the page when it ends, and asks to sign in before anything is sent', async () => {
    const asked = create();
    await session(async () => null, { create: asked });
    await checkSession();
    expect(screen.getByRole('button', { name: 'Enlever Léa' })).toBeInTheDocument();
    await press('Créer ma grille');
    expect(await screen.findByRole('dialog', { name: 'Reconnecte-toi' })).toBeInTheDocument();
    expect(asked).not.toHaveBeenCalled();
  });

  it('lets the server decide when the session could not be checked', async () => {
    const asked = create();
    await session(() => Promise.reject(new Error('offline')), { create: asked });
    await checkSession();
    await press('Créer ma grille');
    await waitFor(() => expect(asked).toHaveBeenCalledOnce());
  });

  it('never shows the words of a player once another one was there', async () => {
    const { whoami } = await session(async () => ({ ...PLAYER, userId: 'player-2' }));
    await checkSession();
    expect(await page('Compose ta grille')).toBeInTheDocument();
    whoami.mockResolvedValue(null);
    await checkSession();
    expect(await screen.findByRole('button', { name: 'J’ai déjà un compte' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Enlever Léa' })).toBeNull();
  });

  it('starts afresh for the next player', async () => {
    await session(async () => ({ ...SUBSCRIBER, userId: 'player-2' }));
    fireEvent.change(screen.getByLabelText('Ton mot'), { target: { value: 'noel2' } });
    expect(screen.getByText(/^Pas de chiffre/)).toBeInTheDocument();
    await checkSession();
    await waitFor(() => expect(screen.queryByRole('button', { name: 'Enlever Léa' })).toBeNull());
    expect(screen.queryByText(/^Pas de chiffre/)).toBeNull();
  });
});

describe('leaving the page while the grid is made', () => {
  async function leave(outcome: 'answer' | 'refuse' = 'answer') {
    let end = () => {};
    const asked = create().mockImplementationOnce(() => new Promise((answer, refuse) => { end = () => (outcome === 'answer' ? answer(puzzle) : refuse(new AuthoredPuzzleError('busy', 'x'))); }));
    const router = await writer({ create: asked });
    await press('Créer ma grille');
    await page('Ta grille arrive');
    await act(() => router.navigate({ to: '/mes-grilles' }));
    await page('Tes grilles');
    return { router, asked, finish: () => act(async () => end()), back: () => act(() => router.navigate({ to: '/creer' })) };
  }

  it('finds it still being made on return, then goes to it', async () => {
    const { router, asked, finish, back } = await leave();
    await back();
    await page('Ta grille arrive');
    await finish();
    expect(await page('Ta grille est prête')).toBeInTheDocument();
    expect(router.state.location.pathname).toBe('/mes-grilles/mine');
    expect(asked).toHaveBeenCalledOnce();
  });

  it('is not called away when it is done, and starts empty on return', async () => {
    const { router, finish, back } = await leave();
    await finish();
    expect(router.state.location.pathname).toBe('/mes-grilles');
    await back();
    await page('Compose ta grille');
    expect(screen.queryByRole('button', { name: /^Enlever/ })).toBeNull();
  });

  it('hears on return that it failed, once', async () => {
    const { router, finish, back } = await leave('refuse');
    await finish();
    await back();
    expect(await screen.findByRole('alert')).toHaveTextContent('Beaucoup de grilles');
    await act(() => router.navigate({ to: '/mes-grilles' }));
    await back();
    await page('Compose ta grille');
    expect(screen.queryByRole('alert')).toBeNull();
    expect(kept()).toHaveLength(5);
  });
});

it('shows the grid where it was being made, without the page coming in', async () => {
  await writer({ create: create() });
  await press('Créer ma grille');
  await page('Ta grille est prête');
  expect(document.querySelector('[data-arrives]')).toBeNull();
});

it('opens the word the server will not have, among all the others', async () => {
  await writer({ create: () => Promise.reject(new AuthoredPuzzleError('refused', 'x', [1])) });
  await press('Créer ma grille');
  expect(await screen.findByText('Ce mot ou sa définition ne passe pas : change-les.')).toBeInTheDocument();
  expect(screen.getByLabelText('Ton mot')).toHaveValue('Dragon');
  expect(kept()).toHaveLength(5);
});
