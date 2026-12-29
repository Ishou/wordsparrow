import { fireEvent, render, screen, waitFor } from '@testing-library/react';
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

async function open(whoami: object | null, custom: Partial<CustomPuzzles> = {}) {
  const customPuzzles: CustomPuzzles = {
    create: vi.fn(async () => ({ id: 'new-grid' }) as Puzzle),
    list: vi.fn(async () => []),
    checkWord: vi.fn(),
    ...custom,
  };
  const root = createRootRoute();
  const at = (path: string, component: () => React.ReactNode) => createRoute({ getParentRoute: () => root, path, component });
  const withAuth = (node: React.ReactNode) => () => (
    <AuthProvider authClient={{ whoami: async () => whoami } as never} getPseudonym={() => 'Lapin 1'}>{node}</AuthProvider>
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
  await waitFor(() => expect(startButton()).toBeEnabled());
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

  it.each([['free', FREE], ['signed-out', null]])('shows a %s player that it is for subscribers, without asking the server', async (_, whoami) => {
    const { customPuzzles } = await open(whoami);
    fireEvent.click(startButton());
    expect(await screen.findByRole('dialog', { name: 'Des grilles sur mesure' })).toBeInTheDocument();
    expect(customPuzzles.create).not.toHaveBeenCalled();
    expect(customPuzzles.list).not.toHaveBeenCalled();
  });

  it('shows the offer when the server says the subscription has ended', async () => {
    await open(SUBSCRIBER, { create: async () => Promise.reject(new CustomPuzzleError('subscription-required', 'x')) });
    fireEvent.click(startButton());
    expect(await screen.findByRole('dialog', { name: 'Des grilles sur mesure' })).toBeInTheDocument();
  });
});
