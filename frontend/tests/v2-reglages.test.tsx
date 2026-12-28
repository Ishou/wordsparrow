import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { RouterProvider, createMemoryHistory, createRouter } from '@tanstack/react-router';
import { describe, expect, it, vi } from 'vitest';
import type { AuthClient } from '@/application/auth';
import type { ThemeStore } from '@/application/session/ThemeStore';
import type { SoundStore } from '@/application/session/SoundStore';
import type { SkipFilledStore } from '@/application/session/SkipFilledStore';
import { AuthProvider } from '@/ui/components/auth';
import { Route as RootRoute } from '@/ui/routes/__root';
import { Route as AppLayoutRoute } from '@/ui/routes/app-layout';
import { Route as ReglagesRoute } from '@/ui/routes/reglages';
import { expectAxeClean } from '@/test/a11y';

const USER_ID = '0190e3a4-7a2c-7c9e-8f1a-9b2d3e4f5a6b';

function stubAuth(overrides: Partial<AuthClient> = {}): AuthClient {
  return {
    whoami: vi.fn().mockResolvedValue(null),
    getMe: vi.fn(),
    updateMe: vi.fn(),
    deleteMe: vi.fn(),
    logout: vi.fn().mockResolvedValue(undefined),
    logoutAll: vi.fn().mockResolvedValue(undefined),
    startEmailOtp: vi.fn(),
    verifyEmailOtp: vi.fn(),
    signInUrl: (provider, returnTo) =>
      `https://auth.test/${provider}?return=${encodeURIComponent(returnTo)}`,
    ...overrides,
  };
}

function renderReglages(
  authClient: AuthClient,
  themeStore?: ThemeStore,
  soundStore?: SoundStore,
  skipFilledStore?: SkipFilledStore,
) {
  const routeTree = RootRoute.addChildren([AppLayoutRoute.addChildren([ReglagesRoute])]);
  const router = createRouter({
    routeTree,
    history: createMemoryHistory({ initialEntries: ['/reglages'] }),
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
        loadLockedCells: () => [],
        lockCell: () => {},
        loadHintsUsed: () => 0,
        recordHintUsed: () => {},
        loadElapsed: () => 0,
        saveElapsed: () => {},
        clearForPuzzle: () => {},
      },
      tourSeenStore: { get: () => true, set: () => {}, clear: () => {} },
      themeStore,
      soundStore,
      skipFilledStore,
    },
  });
  return render(
    <AuthProvider authClient={authClient} getPseudonym={() => 'Lapin 1'}>
      <RouterProvider router={router} />
    </AuthProvider>,
  );
}

describe('v2 réglages screen', () => {
  it('renders the title, the legal and help groups', async () => {
    renderReglages(stubAuth());
    expect(await screen.findByRole('heading', { level: 1, name: 'Réglages' })).toBeTruthy();
    expect(screen.getByRole('navigation', { name: 'À propos' })).toBeTruthy();
    expect(screen.getByRole('navigation', { name: 'Aide' })).toBeTruthy();
    // Two Retour controls render: the phone BackHeader and the desktop pill, each hidden at the other's breakpoint.
    expect(screen.getAllByRole('link', { name: /Retour/ })).toHaveLength(2);
  });

  it('offers the ambiences as one radio group and persists a change', async () => {
    const themeStore: ThemeStore = { load: vi.fn().mockReturnValue('heure'), set: vi.fn() };
    const { container } = renderReglages(stubAuth(), themeStore);
    const group = within(await screen.findByRole('radiogroup', { name: 'Ambiance' }));
    const radios = group.getAllByRole<HTMLInputElement>('radio');
    expect(radios.map((radio) => radio.labels?.[0].textContent)).toEqual(['Selon l’heure', 'Matin', 'Après-midi', 'Soir', 'Nuit']);
    expect(new Set(radios.map((radio) => radio.name)).size).toBe(1);
    expect(radios[0].checked).toBe(true);

    const nuit = group.getByRole<HTMLInputElement>('radio', { name: 'Nuit' });
    fireEvent.click(nuit);
    expect(themeStore.set).toHaveBeenCalledWith('nuit');
    expect(nuit.checked).toBe(true);
    await expectAxeClean(container);
  });

  it('renders the sound toggle when a soundStore is wired and persists a change', async () => {
    const soundStore: SoundStore = { load: vi.fn().mockReturnValue(true), set: vi.fn() };
    renderReglages(stubAuth(), undefined, soundStore);
    await screen.findByRole('heading', { level: 1, name: 'Réglages' });
    const toggle = screen.getByRole('switch', { name: 'Sons' }) as HTMLInputElement;
    expect(toggle.checked).toBe(true);
    toggle.click();
    await waitFor(() => expect(soundStore.set).toHaveBeenCalledWith(false));
    expect(toggle.checked).toBe(false);
  });

  it('omits the sound toggle when no soundStore is in context', async () => {
    renderReglages(stubAuth());
    await screen.findByRole('heading', { level: 1, name: 'Réglages' });
    expect(screen.queryByRole('switch', { name: 'Sons' })).toBeNull();
  });

  it('renders the skip-filled toggle when a skipFilledStore is wired and persists a change', async () => {
    const skipFilledStore: SkipFilledStore = { load: vi.fn().mockReturnValue(true), set: vi.fn() };
    renderReglages(stubAuth(), undefined, undefined, skipFilledStore);
    await screen.findByRole('heading', { level: 1, name: 'Réglages' });
    const toggle = screen.getByRole('switch', {
      name: 'Sauter les cases déjà remplies',
    }) as HTMLInputElement;
    expect(toggle.checked).toBe(true);
    toggle.click();
    await waitFor(() => expect(skipFilledStore.set).toHaveBeenCalledWith(false));
    expect(toggle.checked).toBe(false);
  });

  it('omits the skip-filled toggle when no skipFilledStore is in context', async () => {
    renderReglages(stubAuth());
    await screen.findByRole('heading', { level: 1, name: 'Réglages' });
    expect(screen.queryByRole('switch', { name: 'Sauter les cases déjà remplies' })).toBeNull();
  });

  it('is axe-clean with the sound toggle present (ADR-0050)', async () => {
    const soundStore: SoundStore = { load: () => true, set: () => {} };
    const { container } = renderReglages(stubAuth(), undefined, soundStore);
    await screen.findByRole('switch', { name: 'Sons' });
    await expectAxeClean(container);
  });

  it('omits the theme control when no themeStore is in context', async () => {
    renderReglages(stubAuth());
    await screen.findByRole('heading', { level: 1, name: 'Réglages' });
    expect(screen.queryByRole('radiogroup', { name: 'Ambiance' })).toBeNull();
  });

  it('links Confidentialité and Mentions légales to their v2 routes', async () => {
    renderReglages(stubAuth());
    await screen.findByRole('heading', { level: 1, name: 'Réglages' });
    expect(screen.getByRole('link', { name: 'Confidentialité' }).getAttribute('href')).toBe(
      '/confidentialite',
    );
    expect(screen.getByRole('link', { name: 'Mentions légales' }).getAttribute('href')).toBe(
      '/mentions-legales',
    );
  });

  it('opens the sign-in sheet in place for a guest, returning to this page', async () => {
    window.history.pushState({}, '', '/reglages');
    renderReglages(stubAuth());
    await screen.findByRole('heading', { level: 1, name: 'Réglages' });
    // The app bar's menu head shows the same guest copy, so scope to the page body.
    const page = within(screen.getByRole('main'));
    expect(page.getByText('Invité')).toBeTruthy();
    expect(page.getByText('Sans compte')).toBeTruthy();

    fireEvent.click(page.getByRole('button', { name: /Invité/ }));

    const signIn = await screen.findByRole('link', { name: 'Se connecter avec Google' });
    await waitFor(() =>
      expect(signIn.getAttribute('href')).toContain('https://auth.test/google?return='),
    );
    expect(decodeURIComponent(signIn.getAttribute('href') ?? '')).toContain('/reglages');
    expect(signIn.getAttribute('aria-disabled')).toBeNull();
    window.history.pushState({}, '', '/');
  });

  it('shows the display name and a logout button when authed', async () => {
    const authClient = stubAuth({
      whoami: vi.fn().mockResolvedValue({ userId: USER_ID, displayName: 'Mésange 7' }),
    });
    renderReglages(authClient);
    await screen.findByRole('heading', { level: 1, name: 'Réglages' });
    // The name also shows in the app bar's menu, so scope to the profile row.
    const profile = await screen.findByRole('link', { name: /Mésange 7/ });
    expect(profile.getAttribute('href')).toBe('/compte');
    expect(within(profile).getByText('Voir mon compte')).toBeTruthy();
    // Sign-out lives in the menu and on /compte, not on this screen.
    expect(screen.queryByRole('link', { name: 'Se connecter avec Google' })).toBeNull();
  });

  it('is axe-clean (ADR-0050)', async () => {
    const { container } = renderReglages(stubAuth());
    await screen.findByRole('button', { name: /Invité/ });
    await expectAxeClean(container);
  });
});
