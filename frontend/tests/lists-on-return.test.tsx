import { act, render, screen, waitFor } from '@testing-library/react';
import { RouterProvider, createMemoryHistory, createRootRoute, createRoute, createRouter } from '@tanstack/react-router';
import { describe, expect, it, vi } from 'vitest';
import type { CustomPuzzles, CustomPuzzleSummary } from '@/application';
import type { AuthClient } from '@/application/auth';
import type { LobbyClient, LobbySummary } from '@/application/game';
import type { Pseudonym, SessionId } from '@/domain/game';
import { AuthProvider } from '@/ui/components/auth';
import { ToastProvider } from '@/ui/components/primitives';
import { useGames } from '@/ui/grids/useGames';
import { useCustomGrids } from '@/ui/v2/useCustomGrids';

const authClientFor = (userId: string) => ({
  whoami: vi.fn().mockResolvedValue({ userId, displayName: 'Mésange', capabilities: [] }),
}) as unknown as AuthClient;

const never = () => new Promise<never>(() => {});
const getSession = () => ({ sessionId: 'session' as SessionId, pseudonym: 'Mésange' as Pseudonym });

function Lists({ lobbyClient, customPuzzles }: { readonly lobbyClient: LobbyClient; readonly customPuzzles: CustomPuzzles }) {
  const games = useGames({ lobbyClient, getSession });
  const custom = useCustomGrids(customPuzzles);
  return <p>{games.loading || custom.loading ? 'attente' : `${games.list.length} partie, ${custom.grids.length} grille`}</p>;
}

function open(userId: string, deps: { readonly lobbyClient: LobbyClient; readonly customPuzzles: CustomPuzzles }) {
  const root = createRootRoute();
  const router = createRouter({
    routeTree: root.addChildren([createRoute({ getParentRoute: () => root, path: '/', component: () => <Lists {...deps} /> })]),
    history: createMemoryHistory({ initialEntries: ['/'] }),
  });
  return render(
    <AuthProvider authClient={authClientFor(userId)} getPseudonym={() => 'Mésange'}>
      <ToastProvider><RouterProvider router={router as never} /></ToastProvider>
    </AuthProvider>,
  );
}

describe('the lists of a signed-in player who comes back to a page', () => {
  it('shows the last known ones while the server answers, and only to their player', async () => {
    const listMyLobbiesForUser = vi.fn<LobbyClient['listMyLobbiesForUser']>().mockResolvedValueOnce([{ id: 'a' } as unknown as LobbySummary]).mockImplementation(never);
    const list = vi.fn<CustomPuzzles['list']>().mockResolvedValueOnce([{ id: 'b' } as unknown as CustomPuzzleSummary]).mockImplementation(never);
    const deps = { lobbyClient: { listMyLobbiesForUser } as unknown as LobbyClient, customPuzzles: { list } as unknown as CustomPuzzles };

    const first = open('ana', deps);
    expect(await screen.findByText('1 partie, 1 grille')).toBeInTheDocument();
    first.unmount();

    const second = open('ana', deps);
    expect(await screen.findByText('1 partie, 1 grille')).toBeInTheDocument();
    await waitFor(() => expect(listMyLobbiesForUser).toHaveBeenCalledTimes(2));
    second.unmount();

    open('leo', deps);
    await waitFor(() => expect(listMyLobbiesForUser).toHaveBeenCalledTimes(3));
    await act(async () => {});
    expect(screen.getByText('attente')).toBeInTheDocument();
  });
});
