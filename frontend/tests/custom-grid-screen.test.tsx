import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { createMemoryHistory, createRootRoute, createRoute, createRouter, RouterProvider } from '@tanstack/react-router';
import { describe, expect, it, vi } from 'vitest';
import { CustomPuzzleError, type CustomPuzzles, type CustomPuzzleSummary } from '@/application';
import type { Puzzle } from '@/domain';
import { expectAxeClean } from '@/test/a11y';
import { AuthProvider } from '@/ui/components/auth';
import { CustomGridScreen } from '@/ui/v2/CustomGridScreen';

const SUBSCRIBER = { userId: 'u1', displayName: 'Colibri', capabilities: ['grilles:generate', 'grilles:all'] };
const FREE = { ...SUBSCRIBER, capabilities: [] };
const LAST: CustomPuzzleSummary = { id: 'old', width: 15, height: 12, confirmWords: false, totalLetterCells: 90, createdAt: '2026-12-20T10:00:00Z' };

async function open(whoami: object | null | (() => Promise<unknown>), custom: Partial<CustomPuzzles> = {}, shown: () => Promise<unknown> = () => waitFor(() => expect(startButton()).toBeEnabled()), lastName?: string) {
  const customPuzzles: CustomPuzzles = {
    create: vi.fn(async () => ({ id: 'new-grid' }) as Puzzle),
    list: vi.fn(async () => []),
    checkWord: vi.fn(),
    ...custom,
  };
  const root = createRootRoute();
  const at = (path: string, component: () => React.ReactNode) => createRoute({ getParentRoute: () => root, path, component });
  const withAuth = (node: React.ReactNode) => () => (
    <AuthProvider authClient={{ whoami: typeof whoami === 'function' ? whoami : async () => whoami } as never} getPseudonym={() => 'Lapin 1'} signInMemory={{ load: () => lastName, remember: () => {} }}>{node}</AuthProvider>
  );
  const router = createRouter({
    routeTree: root.addChildren([
      at('/sur-mesure', withAuth(<CustomGridScreen customPuzzles={customPuzzles} />)),
      at('/play', () => null),
      at('/abonnement', () => null),
      at('/grilles', () => null),
    ]),
    history: createMemoryHistory({ initialEntries: ['/sur-mesure'] }),
  });
  const view = render(<RouterProvider router={router} />);
  await shown();
  return { customPuzzles, router, view };
}
const startButton = () => screen.getByRole('button', { name: 'Commencer' });
const press = (name: string) => fireEvent.click(screen.getByRole('button', { name }));

describe('CustomGridScreen', () => {
  it('starts the grid that was asked for and opens it', async () => {
    const { customPuzzles, router, view } = await open(SUBSCRIBER);
    await expectAxeClean(view.container);
    press('7 × 7');
    press('Vérifiés à la fin');
    fireEvent.click(startButton());
    await waitFor(() => expect(router.state.location.href).toBe('/play?grille=new-grid'));
    expect(customPuzzles.create).toHaveBeenCalledWith({ width: 7, height: 7, confirmWords: false });
  });

  it('proposes what the player chose last time', async () => {
    await open(SUBSCRIBER, { list: async () => [LAST] });
    await waitFor(() => expect(screen.getByRole('button', { name: '15 × 12' })).toHaveAttribute('aria-pressed', 'true'));
    expect(screen.getByRole('button', { name: 'Vérifiés à la fin' })).toHaveAttribute('aria-pressed', 'true');
  });

  it('says when a grid could not be made, and lets the player try again', async () => {
    const create = vi.fn().mockRejectedValueOnce(new CustomPuzzleError('failed', 'x')).mockResolvedValueOnce({ id: 'new-grid' });
    const { router } = await open(SUBSCRIBER, { create });
    fireEvent.click(startButton());
    expect(await screen.findByRole('alert')).toHaveTextContent('La grille n’a pas pu être préparée. Réessaie.');
    fireEvent.click(startButton());
    await waitFor(() => expect(router.state.location.pathname).toBe('/play'));
  });

  it('says that many grids are being made, and offers to ask again', async () => {
    const create = vi.fn().mockRejectedValueOnce(new CustomPuzzleError('busy', 'x')).mockResolvedValueOnce({ id: 'new-grid' });
    const { router } = await open(SUBSCRIBER, { create });
    press('7 × 7');
    fireEvent.click(startButton());
    expect(await screen.findByRole('alert')).toHaveTextContent('Beaucoup de grilles se préparent en ce moment. Réessaie dans un instant.');
    press('Réessayer');
    await waitFor(() => expect(router.state.location.pathname).toBe('/play'));
    expect(create).toHaveBeenLastCalledWith({ width: 7, height: 7, confirmWords: true });
  });

  it.each([['free', FREE], ['signed-out', null]])('shows a %s player what the subscription brings, without asking the server', async (_, whoami) => {
    const { customPuzzles, view } = await open(whoami, {}, () => screen.findByRole('link', { name: /Voir l’abonnement/ }));
    expect(screen.getByRole('heading', { level: 1, name: 'Joue à l’infini' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Commencer' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'J’ai déjà un compte' }) !== null).toBe(whoami === null);
    expect(customPuzzles.list).not.toHaveBeenCalled();
    await expectAxeClean(view.container);
  });

  it('shows neither the options nor the offer until the player is known', async () => {
    let answer: (player: object) => void = () => {};
    await open(new Promise((resolve) => { answer = resolve; }), {}, () => screen.findByRole('status'));
    expect(screen.queryByRole('link', { name: /Voir l’abonnement/ })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Commencer' })).toBeNull();
    await act(async () => answer(SUBSCRIBER));
    expect(startButton()).toBeEnabled();
  });

  it('does not sell the subscription to someone known here when the server is away, and checks again on demand', async () => {
    const whoami = vi.fn().mockRejectedValueOnce(new Error('offline')).mockRejectedValueOnce(new Error('offline')).mockResolvedValue(SUBSCRIBER);
    const { view } = await open(whoami, {}, () => screen.findByRole('alert'), 'Colibri');
    expect(screen.getByRole('alert')).toHaveTextContent('Connexion impossible.');
    expect(screen.queryByRole('link', { name: /Voir l’abonnement/ })).toBeNull();
    expect(screen.queryByRole('button', { name: 'J’ai déjà un compte' })).toBeNull();
    await expectAxeClean(view.container);
    press('Réessayer');
    await waitFor(() => expect(whoami).toHaveBeenCalledTimes(2));
    fireEvent.click(await screen.findByRole('button', { name: 'Réessayer' }));
    await waitFor(() => expect(startButton()).toBeEnabled());
  });

  it('keeps the choices on screen when the session ends meanwhile', async () => {
    const whoami = vi.fn().mockResolvedValueOnce(SUBSCRIBER).mockResolvedValue(null);
    await open(whoami);
    press('7 × 7');
    vi.spyOn(Date, 'now').mockReturnValue(Date.now() + 10 * 60_000);
    await act(async () => { document.dispatchEvent(new Event('visibilitychange')); });
    vi.restoreAllMocks();
    expect(whoami).toHaveBeenCalledTimes(2);
    expect(screen.getByRole('button', { name: '7 × 7' })).toHaveAttribute('aria-pressed', 'true');
    expect(startButton()).toBeEnabled();
  });

  it('shows the offer when the server says the subscription has ended', async () => {
    await open(SUBSCRIBER, { create: async () => Promise.reject(new CustomPuzzleError('subscription-required', 'x')) });
    fireEvent.click(startButton());
    expect(await screen.findByRole('dialog', { name: 'Joue à l’infini' })).toBeInTheDocument();
  });
});
