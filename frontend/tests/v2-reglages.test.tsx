import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { RouterProvider, createMemoryHistory, createRouter } from '@tanstack/react-router';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { localStorageSignIn } from '@/infrastructure/session/localStorageSignIn';
import type { AuthClient } from '@/application/auth';
import type { ThemeStore } from '@/application/session/ThemeStore';
import type { SoundStore } from '@/application/session/SoundStore';
import type { Vibration } from '@/application/session/Vibration';
import type { SkipFilledStore } from '@/application/session/SkipFilledStore';
import { localStorageHome } from '@/infrastructure/session/localStorageHome';
import { lastPlayed, rememberPlayed } from '@/infrastructure/session/localStoragePlayed';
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
  vibration?: Vibration,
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
      themeStore,
      soundStore,
      skipFilledStore,
      vibration,
      homeMemory: localStorageHome,
    },
  });
  return render(
    <AuthProvider authClient={authClient} getPseudonym={() => 'Lapin 1'} signInMemory={localStorageSignIn}>
      <RouterProvider router={router} />
    </AuthProvider>,
  );
}

describe('v2 réglages screen', () => {
  afterEach(() => localStorage.clear());

  it('gives a guest a way to keep their progress, the settings and every text', async () => {
    renderReglages(stubAuth());
    expect(await screen.findByRole('heading', { level: 1, name: 'Garde ta progression' })).toBeTruthy();
    expect(screen.queryByRole('link', { name: /^Compte/ })).toBeNull();
    expect(screen.getByRole('link', { name: /^Abonnement/ }).getAttribute('href')).toBe('/abonnement');
    const texts = within(screen.getByRole('navigation', { name: 'Aide et informations' }));
    expect(texts.getAllByRole('link').map((link) => link.getAttribute('href'))).toEqual([
      '/aide', 'mailto:contact@wordsparrow.io', '/a-propos',
    ]);
    const legal = within(screen.getByRole('navigation', { name: 'Liens légaux' }));
    expect(legal.getAllByRole('link').map((link) => link.getAttribute('href'))).toEqual(['/confidentialite', '/mentions-legales', '/conditions-abonnement']);
    expect(screen.getByRole('link', { name: 'Retour' }).getAttribute('href')).toBe('/');
  });

  it.each([
    [['hint', 'admin:signalements'], '/signalements'],
    [['hint'], undefined],
  ])('leads to the reports only with the right to settle them: %j', async (capabilities, href) => {
    renderReglages(stubAuth({ whoami: vi.fn().mockResolvedValue({ userId: USER_ID, displayName: 'Lapin 472', role: 'player', capabilities }) }));
    await screen.findByRole('link', { name: /^Compte/ });
    expect(screen.queryByRole('link', { name: 'Signalements' })?.getAttribute('href')).toBe(href);
  });

  it('shows no reports while the visitor is unknown', async () => {
    renderReglages(stubAuth({ whoami: () => new Promise(() => {}) }));
    await screen.findByRole('status', { name: 'Chargement du compte' });
    expect(screen.queryByRole('link', { name: 'Signalements' })).toBeNull();
  });

  it('offers nothing to press or read in the place kept for an unknown visitor', async () => {
    renderReglages(stubAuth({ whoami: () => new Promise(() => {}) }));
    const place = await screen.findByRole('status', { name: 'Chargement du compte' });
    expect(within(place).queryByRole('heading')).toBeNull();
    expect(within(place).queryByRole('button')).toBeNull();
    expect(within(place).getByText('Garde ta progression').closest('[inert]')).not.toBeNull();
  });

  it.each([['a guest', null], ['a player', { userId: USER_ID, displayName: 'Mésange' }]])('gives %s the settings, then the account, the help and the legal texts', async (_, who) => {
    const { container } = renderReglages(stubAuth({ whoami: vi.fn().mockResolvedValue(who) }));
    await screen.findByRole('heading', { level: 1, name: who ? 'Mésange' : 'Garde ta progression' });
    const stops = [
      screen.getByRole('heading', { level: 1 }),
      screen.getByRole('heading', { level: 2, name: 'Réglages' }),
      ...(who ? [screen.getByRole('link', { name: /^Compte/ })] : []),
      screen.getByRole('link', { name: /^Abonnement/ }),
      screen.getByRole('heading', { level: 2, name: 'Aide et informations' }),
      screen.getByRole('navigation', { name: 'Liens légaux' }),
    ];
    const inPage = [...container.querySelectorAll('*')];
    const places = stops.map((stop) => inPage.indexOf(stop));
    expect(places).toEqual([...places].sort((a, b) => a - b));
  });

  it('shows a returning player their page before the server answers, and forgets them once signed out', async () => {
    localStorage.setItem('wordsparrow.signedInAs', 'Mésange');
    let answer: (value: null) => void = () => {};
    renderReglages({ ...stubAuth(), whoami: () => new Promise((resolve) => { answer = resolve; }) });
    expect(await screen.findByRole('heading', { level: 1, name: 'Mésange' })).toBeTruthy();
    expect(screen.getByRole('link', { name: /^Compte/ })).toBeTruthy();
    expect(screen.queryByLabelText('Chargement du compte')).toBeNull();
    answer(null);
    expect(await screen.findByRole('heading', { level: 1, name: 'Garde ta progression' })).toBeTruthy();
    expect(localStorage.getItem('wordsparrow.signedInAs')).toBe('');
  });

  it('lets a player change their name where it is shown', async () => {
    const whoami = vi.fn().mockResolvedValue({ userId: USER_ID, displayName: 'Mésange' });
    const updateMe = vi.fn(async (displayName: string) => { whoami.mockResolvedValue({ userId: USER_ID, displayName }); });
    renderReglages(stubAuth({ whoami, updateMe }));
    fireEvent.click(await screen.findByRole('button', { name: 'Modifier le pseudo' }));
    fireEvent.change(screen.getByRole('textbox', { name: 'Pseudo' }), { target: { value: 'Merle' } });
    fireEvent.click(screen.getByRole('button', { name: 'Enregistrer' }));
    expect(await screen.findByRole('heading', { level: 1, name: 'Merle' })).toBeTruthy();
    expect(updateMe).toHaveBeenCalledWith('Merle');
  });

  it('signs a player out from their page', async () => {
    localStorageHome.remember({ playedTogether: true });
    rememberPlayed('d-1');
    const whoami = vi.fn().mockResolvedValue({ userId: USER_ID, displayName: 'Mésange' });
    const logout = vi.fn(async () => { whoami.mockResolvedValue(null); });
    renderReglages(stubAuth({ whoami, logout }));
    fireEvent.click(await screen.findByRole('button', { name: 'Se déconnecter' }));
    expect(await screen.findByRole('heading', { level: 1, name: 'Garde ta progression' })).toBeTruthy();
    expect(logout).toHaveBeenCalledOnce();
    expect([localStorageHome.load(), lastPlayed('d-1')]).toEqual([null, null]);
    expect(screen.queryByRole('button', { name: 'Se déconnecter' })).toBeNull();
    expect(await screen.findByText('Déconnecté·e de cet appareil.')).toBeTruthy();
  });

  it('keeps the player signed in, and says so, when signing out fails', async () => {
    localStorageHome.remember({ playedTogether: true });
    rememberPlayed('d-1');
    renderReglages(stubAuth({ whoami: vi.fn().mockResolvedValue({ userId: USER_ID, displayName: 'Mésange' }), logout: vi.fn().mockRejectedValue(new Error('offline')) }));
    fireEvent.click(await screen.findByRole('button', { name: 'Se déconnecter' }));
    expect(await screen.findByText('La déconnexion a échoué. Réessaie.')).toBeTruthy();
    expect(localStorageHome.load()?.playedTogether).toBe(true);
    expect(screen.getByRole('heading', { level: 1, name: 'Mésange' })).toBeTruthy();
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
    await screen.findByRole('heading', { level: 1, name: 'Garde ta progression' });
    const toggle = screen.getByRole('switch', { name: 'Sons' }) as HTMLInputElement;
    expect(toggle.checked).toBe(true);
    toggle.click();
    await waitFor(() => expect(soundStore.set).toHaveBeenCalledWith(false));
    expect(toggle.checked).toBe(false);
  });

  it('omits the sound toggle when no soundStore is in context', async () => {
    renderReglages(stubAuth());
    await screen.findByRole('heading', { level: 1, name: 'Garde ta progression' });
    expect(screen.queryByRole('switch', { name: 'Sons' })).toBeNull();
  });

  it('renders the skip-filled toggle when a skipFilledStore is wired and persists a change', async () => {
    const skipFilledStore: SkipFilledStore = { load: vi.fn().mockReturnValue(true), set: vi.fn() };
    renderReglages(stubAuth(), undefined, undefined, skipFilledStore);
    await screen.findByRole('heading', { level: 1, name: 'Garde ta progression' });
    const toggle = screen.getByRole('switch', {
      name: 'Sauter les cases remplies',
    }) as HTMLInputElement;
    expect(toggle.checked).toBe(true);
    toggle.click();
    await waitFor(() => expect(skipFilledStore.set).toHaveBeenCalledWith(false));
    expect(toggle.checked).toBe(false);
  });

  it('omits the skip-filled toggle when no skipFilledStore is in context', async () => {
    renderReglages(stubAuth());
    await screen.findByRole('heading', { level: 1, name: 'Garde ta progression' });
    expect(screen.queryByRole('switch', { name: 'Sauter les cases remplies' })).toBeNull();
  });

  it('offers three degrees of vibration, and none where nothing can vibrate', async () => {
    const vibration: Vibration = { load: () => 'wins', set: vi.fn(), buzz: vi.fn() };
    const { container, unmount } = renderReglages(stubAuth(), undefined, undefined, undefined, vibration);
    const choices = within(await screen.findByRole('radiogroup', { name: 'Vibrations' }));
    expect(choices.getAllByRole('radio').map((radio) => [(radio as HTMLInputElement).labels![0]!.textContent, (radio as HTMLInputElement).checked])).toEqual([
      ['Aucune', false], ['Les réussites', true], ['Aussi les touches', false],
    ]);
    act(() => choices.getByRole('radio', { name: 'Aucune' }).click());
    expect(vibration.set).toHaveBeenCalledWith('none');
    expect(choices.getByRole('radio', { name: 'Aucune' })).toHaveProperty('checked', true);
    await expectAxeClean(container);
    unmount();
    renderReglages(stubAuth());
    await screen.findByRole('heading', { level: 1, name: 'Garde ta progression' });
    expect(screen.queryByRole('radiogroup', { name: 'Vibrations' })).toBeNull();
  });

  it('is axe-clean with the sound toggle present (ADR-0050)', async () => {
    const soundStore: SoundStore = { load: () => true, set: () => {} };
    const { container } = renderReglages(stubAuth(), undefined, soundStore);
    await screen.findByRole('switch', { name: 'Sons' });
    await expectAxeClean(container);
  });

  it('omits the theme control when no themeStore is in context', async () => {
    renderReglages(stubAuth());
    await screen.findByRole('heading', { level: 1, name: 'Garde ta progression' });
    expect(screen.queryByRole('radiogroup', { name: 'Ambiance' })).toBeNull();
  });

  it('opens the sign-in sheet in place for a guest, returning to this page', async () => {
    window.history.pushState({}, '', '/reglages');
    renderReglages(stubAuth());
    await screen.findByRole('heading', { level: 1, name: 'Garde ta progression' });
    fireEvent.click(screen.getByRole('button', { name: 'Se connecter' }));

    const signIn = await screen.findByRole('link', { name: 'Continuer avec Google' });
    await waitFor(() =>
      expect(signIn.getAttribute('href')).toContain('https://auth.test/google?return='),
    );
    expect(decodeURIComponent(signIn.getAttribute('href') ?? '')).toContain('/reglages');
    expect(signIn.getAttribute('aria-disabled')).toBeNull();
    window.history.pushState({}, '', '/');
  });

  it('names a signed-in player and leads to their account and the offer', async () => {
    const authClient = stubAuth({ whoami: vi.fn().mockResolvedValue({ userId: USER_ID, displayName: 'Mésange 7' }) });
    const { container } = renderReglages(authClient);
    expect(await screen.findByRole('heading', { level: 1, name: 'Mésange 7' })).toBeTruthy();
    expect(screen.getByText('Compte gratuit')).toBeTruthy();
    expect(screen.getByRole('link', { name: /^Compte/ }).getAttribute('href')).toBe('/compte');
    expect(screen.getByRole('link', { name: /^Abonnement/ }).textContent).toContain('Toutes les grilles, sans limite');
    expect(screen.queryByRole('button', { name: 'Se connecter' })).toBeNull();
    await expectAxeClean(container);
  });

  it('is axe-clean (ADR-0050)', async () => {
    const { container } = renderReglages(stubAuth());
    await screen.findByRole('button', { name: 'Se connecter' });
    await expectAxeClean(container);
  });
});
