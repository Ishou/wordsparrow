import { render, screen, waitFor } from '@testing-library/react';
import {
  RouterProvider,
  createMemoryHistory,
  createRouter,
} from '@tanstack/react-router';
import { describe, expect, it, vi } from 'vitest';
import type { AuthClient, GetMeResult } from '@/application/auth';
import { AuthProvider } from '@/ui/components/auth';
import { Route as RootRoute } from '@/ui/routes/__root';
import { Route as AppLayoutRoute } from '@/ui/routes/app-layout';
import { Route as CompteRoute } from '@/ui/routes/compte';

const USER_ID = '0190e3a4-7a2c-7c9e-8f1a-9b2d3e4f5a6b';

function stubAuth(overrides: Partial<AuthClient> = {}): AuthClient {
  return {
    whoami: vi.fn().mockResolvedValue(null),
    getMe: vi.fn(),
    updateMe: vi.fn(),
    deleteMe: vi.fn(),
    logout: vi.fn(),
    logoutAll: vi.fn(),
    startEmailOtp: vi.fn(),
    verifyEmailOtp: vi.fn(),
    signInUrl: (provider, returnTo) =>
      `https://auth.test/${provider}?return=${encodeURIComponent(returnTo)}`,
    ...overrides,
  };
}

function renderCompte(authClient: AuthClient) {
  const routeTree = RootRoute.addChildren([AppLayoutRoute.addChildren([CompteRoute])]);
  const router = createRouter({
    routeTree,
    history: createMemoryHistory({ initialEntries: ['/compte'] }),
    context: {
      authClient,
      getPseudonym: () => 'Lapin 1',
      surveyClient: undefined,
      analytics: undefined,
      puzzleRepository: {
        fetchById: vi.fn(),
        fetchDaily: vi.fn(),
        listDailySummaries: vi.fn().mockResolvedValue({ items: [], hasMore: false }),
      },
      puzzleSolver: { validate: vi.fn(), requestHint: vi.fn(), verify: vi.fn() },
      sessionClient: {
        eraseSession: () => Promise.resolve({ deleted: 0 }),
        getSessionId: () => 'test-session-id',
        clearLocalSession: () => {},
      },
      soloEntriesStore: {
        load: () => [],
        save: () => {},
        readTogether: (read) => read(),
        loadLockedCells: () => [],
        lockCell: () => {},
        loadHintsUsed: () => 0,
        recordHintUsed: () => {},
        loadElapsed: () => 0,
        saveElapsed: () => {},
        clearForPuzzle: () => {},
      },
      tourSeenStore: { get: () => true, set: () => {}, clear: () => {} },
    },
  });
  return render(
    <AuthProvider authClient={authClient} getPseudonym={() => 'Lapin 1'}>
      <RouterProvider router={router} />
    </AuthProvider>,
  );
}

describe('/compte auth-hydration', () => {
  it('renders the account form once whoami resolves authed', async () => {
    const me: GetMeResult = {
      id: USER_ID,
      displayName: 'Lapin 472',
      createdAt: '2026-01-01T00:00:00Z',
      providers: [{ provider: 'google', linkedAt: '2026-01-01T00:00:00Z' }],
      email: 'lapin@example.com',
    };
    const authClient = stubAuth({
      whoami: vi.fn().mockResolvedValue({ userId: USER_ID, displayName: 'Lapin 472' }),
      getMe: vi.fn().mockResolvedValue(me),
    });
    renderCompte(authClient);
    // v2 CompteScreen renders read-mode once authed: the display name + the edit affordance, not the anon sign-in.
    await waitFor(() =>
      expect(screen.getByRole('button', { name: /Modifier le pseudonyme/i })).toBeInTheDocument(),
    );
    expect(screen.getAllByText('Lapin 472').length).toBeGreaterThan(0);
    expect(screen.getByRole('heading', { level: 1, name: /Mon compte/i })).toBeInTheDocument();
  });

  it('surfaces the collected email once getMe resolves', async () => {
    const me: GetMeResult = {
      id: USER_ID,
      displayName: 'Lapin 472',
      createdAt: '2026-01-01T00:00:00Z',
      providers: [{ provider: 'google', linkedAt: '2026-01-01T00:00:00Z' }],
      email: 'lapin@example.com',
    };
    const authClient = stubAuth({
      whoami: vi.fn().mockResolvedValue({ userId: USER_ID, displayName: 'Lapin 472' }),
      getMe: vi.fn().mockResolvedValue(me),
    });
    renderCompte(authClient);
    await waitFor(() => expect(screen.getByText('lapin@example.com')).toBeInTheDocument());
    expect(screen.getByText(/Adresse e-mail/i)).toBeInTheDocument();
  });

  it('shows a graceful fallback when no email is on file', async () => {
    const me: GetMeResult = {
      id: USER_ID,
      displayName: 'Lapin 472',
      createdAt: '2026-01-01T00:00:00Z',
      providers: [{ provider: 'google', linkedAt: '2026-01-01T00:00:00Z' }],
    };
    const authClient = stubAuth({
      whoami: vi.fn().mockResolvedValue({ userId: USER_ID, displayName: 'Lapin 472' }),
      getMe: vi.fn().mockResolvedValue(me),
    });
    renderCompte(authClient);
    await waitFor(() => expect(screen.getByText('Non renseignée')).toBeInTheDocument());
  });

  it('announces a toast when getMe fails to load the profile details', async () => {
    const authClient = stubAuth({
      whoami: vi.fn().mockResolvedValue({ userId: USER_ID, displayName: 'Lapin 472' }),
      getMe: vi.fn().mockRejectedValue(new Error('offline')),
    });
    renderCompte(authClient);
    await waitFor(() =>
      expect(screen.getByRole('alert')).toHaveTextContent(/Impossible de charger les détails du profil/i),
    );
  });
});
