import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { RouterProvider, createMemoryHistory, createRoute, createRouter } from '@tanstack/react-router';
import { describe, expect, it, vi } from 'vitest';
import type { ReactNode } from 'react';
import type { AuthClient, WhoAmIResult } from '@/application/auth';
import type { SignalementHistoryItem, SignalementSummary, SurveyClient } from '@/application/survey';
import { AuthProvider } from '@/ui/components/auth';
import { ToastProvider } from '@/ui/components/primitives';
import { Route as RootRoute } from '@/ui/routes/__root';
import { SignalementsScreen } from '@/ui/routes/signalements.lazy';

// Two sibling routes mirror the real per-tab routing: SignalementsPage reads context off RootRoute, so both resolve against the stubbed context.
const GatedSignalementsRoute = createRoute({
  getParentRoute: () => RootRoute,
  path: '/signalements',
  component: () => <SignalementsScreen onglet="a-traiter" />,
});

const GatedHistoriqueRoute = createRoute({
  getParentRoute: () => RootRoute,
  path: '/signalements/historique',
  component: () => <SignalementsScreen onglet="historique" />,
});

const MAINTAINER: WhoAmIResult = {
  userId: '0190e3a4-7a2c-7c9e-8f1a-9b2d3e4f5a6b',
  displayName: 'Lapin 472',
  role: 'maintainer',
  capabilities: ['admin:signalements'],
};

const PLAYER: WhoAmIResult = {
  userId: '0190e3a4-7a2c-7c9e-8f1a-9b2d3e4f5a6b',
  displayName: 'Renard 423',
  role: 'player',
  capabilities: ['hint'],
};

function authClientFor(whoami: WhoAmIResult | null, latch?: Promise<void>): AuthClient {
  return {
    async whoami() {
      if (latch) await latch;
      return whoami;
    },
    getMe: vi.fn(),
    updateMe: vi.fn(),
    deleteMe: vi.fn(),
    logout: vi.fn(),
    logoutAll: vi.fn(),
    startEmailOtp: vi.fn(),
    verifyEmailOtp: vi.fn(),
    signInUrl: (provider: string, returnTo: string) => `https://auth.test/${provider}?return=${returnTo}`,
  } as unknown as AuthClient;
}

function summary(over: Partial<SignalementSummary> = {}): SignalementSummary {
  return {
    reportId: '0190e3a4-7a2c-7c9e-8f1a-000000000001',
    wordText: 'CHAT',
    clueText: 'Animal qui miaule',
    reason: 'erreur_sens',
    surface: 'daily',
    puzzleId: '0190e3a4-7a2c-7c9e-8f1a-0000000000ab',
    count: 2,
    latestNote: 'contre-sens',
    latestAt: '2026-07-11T10:00:00Z',
    mine: false,
    ...over,
  };
}

function historyItem(over: Partial<SignalementHistoryItem> = {}): SignalementHistoryItem {
  return {
    reportId: '0190e3a4-7a2c-7c9e-8f1a-000000000002',
    wordText: 'CHIEN',
    clueText: 'Animal qui aboie',
    reason: 'erreur_sens',
    surface: 'daily',
    puzzleId: null,
    note: null,
    decision: 'action',
    triagedAt: '2026-07-11T12:00:00Z',
    ...over,
  };
}

function stubSurveyClient(over: Partial<SurveyClient> = {}): SurveyClient {
  return {
    listSignalements: vi.fn().mockResolvedValue([summary()]),
    decideSignalement: vi.fn().mockResolvedValue(undefined),
    listHandledSignalements: vi.fn().mockResolvedValue([historyItem()]),
    ...over,
  } as unknown as SurveyClient;
}

function renderGate(authClient: AuthClient, initialPath = '/signalements', surveyClient = stubSurveyClient()): ReactNode {
  const router = createRouter({
    routeTree: RootRoute.addChildren([GatedSignalementsRoute, GatedHistoriqueRoute]),
    history: createMemoryHistory({ initialEntries: [initialPath] }),
    context: {
      authClient,
      getPseudonym: () => 'Lapin 1',
      surveyClient,
      correctionClient: { previewCorrection: vi.fn().mockResolvedValue({ affectedDailies: 1, affectedSolo: 0 }) },
      puzzleRepository: {
        fetchById: vi.fn(),
        fetchDaily: vi.fn(),
        listDailySummaries: vi.fn().mockResolvedValue({ items: [], hasMore: false }),
      },
      puzzleSolver: { validate: vi.fn(), verify: vi.fn() },
      sessionClient: {
        eraseSession: () => Promise.resolve({ deleted: 0 }),
        getSessionId: () => 'test-session-id',
        clearLocalSession: () => {},
      },
      soloEntriesStore: {
        load: () => [],
        save: () => {},
        loadLockedCells: () => [],
        lockCell: () => {},
        loadHintsUsed: () => 0,
        recordHintUsed: () => {},
        loadElapsed: () => 0,
        saveElapsed: () => {},
        clearForPuzzle: () => {},
      },
    } as never,
  });
  return (
    <AuthProvider authClient={authClient} getPseudonym={() => 'Lapin 1'}>
      <ToastProvider>
        <RouterProvider router={router} />
      </ToastProvider>
    </AuthProvider>
  );
}

describe('/signalements capability gate (no flash of the page identity)', () => {
  it('shows an authorized maintainer what is reported, where, and how to settle it', async () => {
    render(renderGate(authClientFor(MAINTAINER)));

    expect(await screen.findByRole('heading', { level: 1, name: 'Signalements' })).toBeInTheDocument();
    expect(await screen.findByText('CHAT')).toBeInTheDocument();
    expect(screen.getByText(/Grille du jour/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Classer CHAT' })).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Corriger CHAT' }));
    expect((await screen.findByRole('link', { name: 'Ouvrir la grille' })).getAttribute('href')).toBe('/play?grille=0190e3a4-7a2c-7c9e-8f1a-0000000000ab');
  });

  it('never reveals the signalements heading while the gate is loading', async () => {
    let release!: () => void;
    const latch = new Promise<void>((resolve) => { release = resolve; });
    render(renderGate(authClientFor(MAINTAINER, latch)));

    expect(await screen.findByRole('status')).toHaveTextContent('Chargement…');
    expect(screen.queryByRole('heading', { name: 'Signalements' })).toBeNull();
    expect(screen.queryByText('CHAT')).toBeNull();
    release();
  });

  it('renders the 404 (never the signalements heading) for an unauthorized user, and asks for no report', async () => {
    const surveyClient = stubSurveyClient();
    render(renderGate(authClientFor(PLAYER), '/signalements', surveyClient));

    await waitFor(() => expect(screen.getByText("Cette page s’est envolée")).toBeInTheDocument());
    expect(screen.queryByRole('heading', { name: 'Signalements' })).toBeNull();
    expect(surveyClient.listSignalements).not.toHaveBeenCalled();
  });

  it('goes to the history, which shows what is settled and not what waits, and back', async () => {
    render(renderGate(authClientFor(MAINTAINER)));

    expect(await screen.findByText('CHAT')).toBeInTheDocument();
    expect(screen.queryByText('CHIEN')).toBeNull();

    fireEvent.click(screen.getByRole('link', { name: 'Historique' }));

    expect(await screen.findByText('CHIEN')).toBeInTheDocument();
    expect(screen.queryByText('CHAT')).toBeNull();

    fireEvent.click(screen.getAllByRole('link', { name: 'Retour' })[0]!);

    expect(await screen.findByText('CHAT')).toBeInTheDocument();
    expect(screen.queryByText('CHIEN')).toBeNull();
  });

  it('deep-links straight to the history (F5 stays put) via /signalements/historique', async () => {
    render(renderGate(authClientFor(MAINTAINER), '/signalements/historique'));

    expect(await screen.findByText('CHIEN')).toBeInTheDocument();
    expect(screen.queryByText('CHAT')).toBeNull();
    expect(screen.getByRole('heading', { level: 1, name: 'Historique' })).toBeInTheDocument();
  });

  it('says when nothing waits, and leaves a way to the history', async () => {
    render(renderGate(authClientFor(MAINTAINER), '/signalements', stubSurveyClient({ listSignalements: vi.fn().mockResolvedValue([]) })));

    expect(await screen.findByRole('heading', { name: 'Rien à traiter' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Historique' })).toBeInTheDocument();
  });

  it('offers to try again when the reports cannot be read', async () => {
    const listSignalements = vi.fn().mockRejectedValueOnce(new Error('offline')).mockResolvedValue([summary()]);
    render(renderGate(authClientFor(MAINTAINER), '/signalements', stubSurveyClient({ listSignalements })));

    expect(await screen.findByRole('alert')).toHaveTextContent('Impossible à charger.');
    fireEvent.click(screen.getByRole('button', { name: 'Réessayer' }));
    expect(await screen.findByText('CHAT')).toBeInTheDocument();
  });
});
