import { useState } from 'react';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import {
  RouterProvider,
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
} from '@tanstack/react-router';
import type { ReactElement } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { AuthClient } from '@/application/auth';
import type { Instant, Lobby, PlayerId, Pseudonym, SessionId } from '@/domain/game';
import { AuthProvider } from '@/ui/components/auth';
import { SalonScreen, type SalonScreenProps } from '@/ui/v2/multiplayer/SalonScreen';
import { expectAxeClean } from '@/test/a11y';

vi.mock('@phosphor-icons/react', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@phosphor-icons/react')>();
  return {
    ...actual,
    Copy: (props: Record<string, unknown>) => <svg data-testid="icon-copy" {...props} />,
    ShareNetwork: (props: Record<string, unknown>) => <svg data-testid="icon-share" {...props} />,
  };
});

const TOUCH_PRIMARY_QUERY = '(any-pointer: coarse) and (any-hover: none)';
const originalMatchMedia = window.matchMedia;

// `useTouchPrimary` reads this query; `true` = touch-primary device.
function stubMatchMedia(matches: boolean) {
  window.matchMedia = vi.fn().mockReturnValue({
    matches,
    media: TOUCH_PRIMARY_QUERY,
    onchange: null,
    addEventListener: () => {},
    removeEventListener: () => {},
    addListener: () => {},
    removeListener: () => {},
    dispatchEvent: () => false,
  }) as unknown as typeof window.matchMedia;
}

// `useCanNativeShare` also gates on `navigator.share`, absent by default in jsdom.
function stubNativeShareApi() {
  Object.defineProperty(navigator, 'share', {
    configurable: true,
    value: vi.fn().mockResolvedValue(undefined),
  });
}

// PhoneShell always mounts DesktopAppBar (CSS-hidden on phone), which renders MenuSheet and reads useAuth().
function fakeAuthClient(): AuthClient {
  return {
    whoami: vi.fn().mockResolvedValue(null),
    getMe: vi.fn(),
    updateMe: vi.fn(),
    deleteMe: vi.fn(),
    logout: vi.fn(),
    logoutAll: vi.fn(),
    startEmailOtp: vi.fn(),
    verifyEmailOtp: vi.fn(),
    signInUrl: (provider, returnTo) => `https://auth.test/${provider}?return_to=${returnTo}`,
  };
}

// SalonScreen renders the v2 BackHeader, whose TanStack <Link> needs a router context.
function renderInRouter(element: ReactElement) {
  const rootRoute = createRootRoute();
  const route = createRoute({
    getParentRoute: () => rootRoute,
    path: '/',
    component: () => (
      <AuthProvider authClient={fakeAuthClient()} getPseudonym={() => 'Renard 423'}>
        {element}
      </AuthProvider>
    ),
  });
  const router = createRouter({
    routeTree: rootRoute.addChildren([route]),
    history: createMemoryHistory({ initialEntries: ['/'] }),
  });
  return render(<RouterProvider router={router} />);
}

const ownerId = '0190e3a4-7a2c-7c9e-8f1a-9b2d3e4f5a6b' as SessionId;
const guestId = '0190e3a4-7a2c-7c9e-8f1a-9b2d3e4f5a6c' as SessionId;
// Anon: playerId equals sessionId (ADR-0066 (e)).
const ownerPlayerId = ownerId as unknown as PlayerId;
const guestPlayerId = guestId as unknown as PlayerId;

const baseLobby: Lobby = {
  ownerSessionId: ownerId,
  players: [
    { playerId: ownerPlayerId, sessionId: ownerId, pseudonym: 'Mésange' as Pseudonym, joinedAt: '2026-06-27T15:30:00Z' as Instant },
    { playerId: guestPlayerId, sessionId: guestId, pseudonym: 'Amie' as Pseudonym, joinedAt: '2026-06-27T15:31:00Z' as Instant },
  ],
  state: 'WAITING',
  gridConfig: { width: 9, height: 9 },
  game: null,
  code: 'A2B3C4',
};

function renderSalon(overrides: Partial<SalonScreenProps> = {}) {
  const props: SalonScreenProps = {
    lobby: baseLobby,
    currentPlayerId: ownerPlayerId,
    isHost: true,
    connectionState: 'connected',
    pseudonymError: null,
    isStarting: false,
    canStart: true,
    isRotating: false,
    onRename: vi.fn(),
    onSetGridConfig: vi.fn(),
    onRemovePlayer: vi.fn(),
    onStart: vi.fn(),
    onRotateCode: vi.fn(),
    onCopyShareUrl: vi.fn(),
    onLeave: vi.fn(),
    onClearPseudonymError: vi.fn(),
    ...overrides,
  };
  return { props, ...renderInRouter(<SalonScreen {...props} />) };
}

// The router mounts asynchronously; await the heading before synchronous queries.
async function renderSalonReady(overrides: Partial<SalonScreenProps> = {}) {
  const result = renderSalon(overrides);
  await screen.findByRole('heading', { level: 1, name: 'Partie à plusieurs' });
  return result;
}

describe('v2 SalonScreen', () => {
  beforeEach(() => stubMatchMedia(false));
  afterEach(() => {
    window.matchMedia = originalMatchMedia;
    // @ts-expect-error -- test-only teardown of a jsdom stub.
    delete navigator.share;
  });

  it('shows the copy icon and label on a non-touch device', async () => {
    await renderSalonReady();
    expect(screen.getByRole('button', { name: /Copier le lien/ })).toBeTruthy();
    expect(screen.getByTestId('icon-copy')).toBeTruthy();
    expect(screen.queryByTestId('icon-share')).toBeNull();
  });

  it('lets the host remove another player, once they have answered', async () => {
    const { props } = await renderSalonReady();
    expect(screen.queryByRole('button', { name: 'Retirer Mésange' })).toBeNull();
    const press = (name: string) => fireEvent.click(screen.getByRole('button', { name }));
    press('Retirer Amie');
    const question = await screen.findByRole('alertdialog', { name: 'Retirer Amie ?' });
    await waitFor(() => expect(question).toHaveFocus());
    expect(question).toHaveAccessibleDescription('Le code change : les liens déjà envoyés ne marcheront plus.');
    press('Annuler');
    await waitFor(() => expect(screen.getByRole('button', { name: 'Retirer Amie' })).toHaveFocus());
    expect(props.onRemovePlayer).not.toHaveBeenCalled();
    press('Retirer Amie');
    await waitFor(() => expect(screen.getByRole('alertdialog')).toHaveFocus());
    press('Je retire Amie');
    expect(props.onRemovePlayer).toHaveBeenCalledExactlyOnceWith(guestPlayerId);
    await waitFor(() => expect(screen.getByRole('heading', { name: 'Joueurs, 2 sur 8' })).toHaveFocus());
  });

  it('closes the question for good when the host loses the role', async () => {
    let host!: (isHost: boolean) => void;
    const { props } = renderSalon();
    cleanup();
    const Salon = () => {
      const [isHost, setIsHost] = useState(true);
      host = setIsHost;
      return <SalonScreen {...props} isHost={isHost} />;
    };
    renderInRouter(<Salon />);
    fireEvent.click(await screen.findByRole('button', { name: 'Retirer Amie' }));
    await waitFor(() => expect(screen.getByRole('alertdialog')).toHaveFocus());
    act(() => host(false));
    await waitFor(() => expect(screen.getByRole('heading', { name: 'Joueurs, 2 sur 8' })).toHaveFocus());
    act(() => host(true));
    expect(screen.queryByRole('alertdialog')).toBeNull();
  });

  it('offers no removal to who does not host', async () => {
    await renderSalonReady({ isHost: false, currentPlayerId: guestPlayerId });
    expect(screen.queryByRole('button', { name: /^Retirer/ })).toBeNull();
  });

  it('shows the share icon and label on a touch device with navigator.share', async () => {
    stubMatchMedia(true);
    stubNativeShareApi();
    await renderSalonReady();
    expect(screen.getByRole('button', { name: /Partager le lien/ })).toBeTruthy();
    expect(screen.getByTestId('icon-share')).toBeTruthy();
    expect(screen.queryByTestId('icon-copy')).toBeNull();
  });

  it('falls back to the copy icon and label on a touch device without navigator.share', async () => {
    stubMatchMedia(true);
    await renderSalonReady();
    expect(screen.getByRole('button', { name: /Copier le lien/ })).toBeTruthy();
    expect(screen.getByTestId('icon-copy')).toBeTruthy();
    expect(screen.queryByTestId('icon-share')).toBeNull();
  });

  it('renders the title, the code and the copy + quitter affordances', async () => {
    await renderSalonReady();
    // Code is masked by default; reveal it before asserting the value.
    expect(screen.queryByText('A2B3C4')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: /Afficher le code/ }));
    expect(screen.getByText('A2B3C4')).toBeTruthy();
    expect(screen.getByRole('button', { name: /Copier le lien/ })).toBeTruthy();
    expect(screen.getByRole('button', { name: /Quitter/ })).toBeTruthy();
  });

  it.each([true, false])('keeps the place of the card until the code comes, host: %s', async (isHost) => {
    const { container } = await renderSalonReady({ lobby: { ...baseLobby, code: undefined }, isHost });
    const buttons = [/Afficher le code/, /Copier le lien/, ...(isHost ? [/Nouveau code/] : [])].map((name) => screen.getByRole('button', { name }));
    for (const button of buttons) {
      expect(button).toBeDisabled();
      expect(button).toHaveAttribute('aria-busy', 'true');
    }
    expect(screen.getByText('••••••')).toBeTruthy();
    await expectAxeClean(container);
  });

  it('lists every player with the host badge, the player’s own row and the free seats', async () => {
    await renderSalonReady();
    expect(screen.getByText('Joueurs, 2 sur 8')).toBeTruthy();
    const [host, friend, free] = screen.getAllByRole('listitem');
    expect(host).toHaveTextContent(/Mésange.*Toi.*Hôte/);
    expect(friend).toHaveTextContent(/Amie.*En ligne/);
    expect(free).toHaveTextContent('Encore 6 places');
  });

  it('shows owner controls (grid-size + Jouer) for the owner', async () => {
    await renderSalonReady();
    expect(screen.getByRole('button', { name: 'Lancer la partie' })).toBeTruthy();
    expect(screen.getByRole('group', { name: 'Taille de la grille' })).toBeTruthy();
    expect(screen.getByRole('button', { name: '9 × 9' }).getAttribute('aria-pressed')).toBe('true');
    expect(screen.getByRole('button', { name: /Nouveau code/ })).toBeTruthy();
  });

  it('exposes the 28×20 landscape preset and emits (28, 20) on selection', async () => {
    const { props } = await renderSalonReady();
    fireEvent.click(screen.getByRole('button', { name: '28 × 20' }));
    expect(props.onSetGridConfig).toHaveBeenCalledWith(28, 20);
  });

  it('reflects a 28×20 lobby config as the pressed preset', async () => {
    const landscape: Lobby = { ...baseLobby, gridConfig: { width: 28, height: 20 } };
    await renderSalonReady({ lobby: landscape });
    expect(screen.getByRole('button', { name: '28 × 20' }).getAttribute('aria-pressed')).toBe('true');
    expect(screen.getByRole('button', { name: '15 × 12' }).getAttribute('aria-pressed')).toBe('false');
  });

  it('hides owner controls for a non-owner', async () => {
    await renderSalonReady({ isHost: false });
    expect(screen.queryByRole('button', { name: 'Lancer la partie' })).toBeNull();
    expect(screen.queryByRole('group', { name: 'Taille de la grille' })).toBeNull();
    expect(screen.queryByRole('button', { name: /Nouveau code/ })).toBeNull();
    // The code (after reveal) + copy + quitter stay available to everyone.
    fireEvent.click(screen.getByRole('button', { name: /Afficher le code/ }));
    expect(screen.getByText('A2B3C4')).toBeTruthy();
    expect(screen.getByRole('button', { name: /Quitter/ })).toBeTruthy();
  });

  it('tells an invited player who starts the game, and on which size', async () => {
    await renderSalonReady({ isHost: false, currentPlayerId: guestPlayerId });
    expect(screen.getByRole('heading', { name: 'Mésange va lancer la partie' })).toBeTruthy();
    expect(screen.getByText('Grille 9 × 9, choisie par l’hôte')).toBeTruthy();
  });

  const without = (away: PlayerId): Lobby => ({ ...baseLobby, players: baseLobby.players.map((p) => (p.playerId === away ? { ...p, absent: true } : p)) });

  it('says who is not there for now, never the player themselves', async () => {
    const { container, unmount } = await renderSalonReady({ lobby: without(guestPlayerId) });
    expect(screen.getByText('Amie').closest('li')).toHaveTextContent('Pas là pour l’instant');
    expect(screen.queryByText('En ligne')).toBeNull();
    expect(screen.getByRole<HTMLButtonElement>('button', { name: 'Lancer la partie' }).disabled).toBe(false);
    await expectAxeClean(container);
    unmount();
    await renderSalonReady({ lobby: without(ownerPlayerId) });
    expect(screen.getByText('En ligne')).toBeTruthy();
    expect(screen.queryByText('Pas là pour l’instant')).toBeNull();
  });

  it('tells an invited player that the host is away', async () => {
    const guest = { isHost: false, currentPlayerId: guestPlayerId };
    const { container, unmount } = await renderSalonReady({ ...guest, lobby: without(ownerPlayerId) });
    expect(screen.getByRole('heading', { name: 'L’hôte n’est pas là pour l’instant' })).toBeTruthy();
    expect(screen.getByText('La partie pourra commencer à son retour.')).toBeVisible();
    expect(screen.queryByRole('heading', { name: 'Mésange va lancer la partie' })).toBeNull();
    await expectAxeClean(container);
    unmount();
    await renderSalonReady({ ...guest, lobby: without(guestPlayerId) });
    expect(screen.getByRole('heading', { name: 'Mésange va lancer la partie' })).toBeTruthy();
    expect(screen.queryByRole('heading', { name: 'L’hôte n’est pas là pour l’instant' })).toBeNull();
  });

  it('renames the player from their own row', async () => {
    const { props } = await renderSalonReady();
    fireEvent.click(screen.getByRole('button', { name: 'Changer mon pseudo' }));
    const input = screen.getByRole('textbox', { name: 'Ton pseudonyme' });
    expect(input).toHaveAttribute('type', 'search');
    fireEvent.change(input, { target: { value: 'Pinson' } });
    fireEvent.keyDown(input, { key: 'Enter' });
    expect(props.onRename).toHaveBeenCalledExactlyOnceWith('Pinson');
    expect(screen.queryByRole('textbox')).toBeNull();
  });

  it('says why a new name was refused', async () => {
    await renderSalonReady({ pseudonymError: 'Ce pseudo est déjà pris.' });
    expect(screen.getByRole('alert')).toHaveTextContent('Ce pseudo est déjà pris.');
  });

  it('wires the action callbacks', async () => {
    const { props } = await renderSalonReady();
    fireEvent.click(screen.getByRole('button', { name: 'Lancer la partie' }));
    expect(props.onStart).toHaveBeenCalledOnce();
    fireEvent.click(screen.getByRole('button', { name: /Copier le lien/ }));
    expect(props.onCopyShareUrl).toHaveBeenCalledOnce();
    fireEvent.click(screen.getByRole('button', { name: /Quitter/ }));
    expect(props.onLeave).toHaveBeenCalledOnce();
    fireEvent.click(screen.getByRole('button', { name: '11 × 11' }));
    expect(props.onSetGridConfig).toHaveBeenCalledWith(11, 11);
  });

  it('disables Jouer and flips the label while starting', async () => {
    await renderSalonReady({ isStarting: true });
    const jouer = screen.getByRole('button', { name: 'Démarrage…' });
    expect(jouer).toHaveAttribute('aria-disabled', 'true');
  });

  it('renders no in-page connection banner — connection status is toast-owned', async () => {
    await renderSalonReady({ connectionState: 'disconnected' });
    expect(screen.queryByText(/Connexion perdue/)).toBeNull();
    expect(screen.queryByText(/Connexion à la partie/)).toBeNull();
  });

  describe('choosing the game (ADR-0133)', () => {
    const together: Lobby = { ...baseLobby, mode: 'TOGETHER' };
    const race: Lobby = { ...baseLobby, mode: 'RACE' };

    it('lets the host choose a race, before the code', async () => {
      const { props } = await renderSalonReady({ lobby: together, onSetMode: vi.fn() });
      const choice = screen.getByRole('group', { name: 'Le jeu' });
      expect(choice.compareDocumentPosition(screen.getByRole('button', { name: /Afficher le code/ }))).toBe(Node.DOCUMENT_POSITION_FOLLOWING);
      expect(screen.getByRole('button', { name: 'Ensemble une seule grille', pressed: true })).toBeTruthy();
      const drawn = [...choice.querySelectorAll('button')].map((b) => b.querySelector('svg[viewBox]')!.getAttribute('viewBox'));
      expect(drawn).toEqual(['0 0 64 48', '0 0 106 33']);
      fireEvent.click(screen.getByRole('button', { name: 'Course chacun sa grille', pressed: false }));
      expect(props.onSetMode).toHaveBeenCalledExactlyOnceWith('RACE');
      expect(screen.getByRole('button', { name: 'Lancer la partie' })).toBeTruthy();
    });

    it('says « course » on the start button once chosen', async () => {
      const { container } = await renderSalonReady({ lobby: race, onSetMode: vi.fn() });
      expect(screen.getByRole('button', { name: /^Course/, pressed: true })).toBeTruthy();
      expect(screen.getByRole('button', { name: 'Lancer la course' })).toBeTruthy();
      await expectAxeClean(container);
    });

    it('keeps the start button shut while nobody else is there, and says so on it', async () => {
      const { props, container } = await renderSalonReady({ lobby: race, canStart: false });
      const start = screen.getByRole<HTMLButtonElement>('button', { name: 'En attente d’un autre joueur' });
      expect(start).toHaveAttribute('aria-disabled', 'true');
      start.focus();
      expect(start).toHaveFocus();
      fireEvent.click(start);
      expect(props.onStart).not.toHaveBeenCalled();
      expect(screen.getAllByRole('status').map((said) => said.textContent)).toContain('En attente d’un autre joueur');
      await expectAxeClean(container);
    });

    it('tells an invited player what is coming, without the choice', async () => {
      const guest = { isHost: false, currentPlayerId: guestPlayerId, onSetMode: vi.fn() };
      const { unmount } = await renderSalonReady({ ...guest, lobby: race });
      expect(screen.getByRole('heading', { name: 'Mésange va lancer la course' })).toBeTruthy();
      expect(screen.getByText('Chacun sa grille, la même pour tous')).toBeTruthy();
      expect(document.querySelector('svg[viewBox="0 0 106 33"]')).not.toBeNull();
      expect(screen.queryByRole('group', { name: 'Le jeu' })).toBeNull();
      unmount();
      await renderSalonReady({ ...guest, lobby: { ...race, ownerSessionId: 'gone' as SessionId } });
      expect(screen.getByRole('heading', { name: 'L’hôte va lancer la course' })).toBeTruthy();
    });

    it('offers nothing when the server knows no races', async () => {
      const { unmount } = await renderSalonReady({ onSetMode: vi.fn() });
      expect(screen.queryByText('Le jeu')).toBeNull();
      unmount();
      const guest = await renderSalonReady({ isHost: false, currentPlayerId: guestPlayerId });
      expect(guest.container.querySelector('svg[viewBox="0 0 64 48"]')).toBeNull();
    });
  });

  it('is axe-clean for the owner (ADR-0050)', async () => {
    const { container } = await renderSalonReady();
    await expectAxeClean(container);
  });

  it('is axe-clean for a non-owner (ADR-0050)', async () => {
    const { container } = await renderSalonReady({ isHost: false });
    await expectAxeClean(container);
  });
});
