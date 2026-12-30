import { useCallback, useEffect, useState, type ReactNode } from 'react';
import { useNavigate } from '@tanstack/react-router';
import type { AuthClient } from '@/application/auth';
import { LobbyClientError, type LobbyClient, type LobbySummary } from '@/application/game';
import { forgetExpectedGame, rememberSharedGame, type HomeMemory } from '@/application/session/HomeMemory';
import type { LobbyId, Pseudonym, SessionId } from '@/domain/game';
import { useAuth } from '@/ui/components/auth';
import { useCanSubscribe } from '@/ui/components/billing';
import { useCreateOrResume } from '@/ui/components/lobby/useCreateOrResume';
import { useToast } from '@/ui/components/primitives';
import { HostSignInSheet } from '@/ui/home/HostSignInSheet';
import { t } from '@/ui/i18n';
import { keepAsking, QUIET_MS } from '@/ui/lib/keepAsking';
import { useLate } from '@/ui/lib/useLate';
import { claimRefusal } from '@/ui/v2/multiplayer/ClaimButton';
import { OwnedGameModal } from '@/ui/v2/multiplayer/OwnedGameModal';
import { withOwnerSeated } from './gamesModel';
import type { NewGameProps } from './NewGameButtons';

export interface GamesDeps {
  readonly lobbyClient: LobbyClient;
  readonly getSession: () => { readonly sessionId: SessionId; readonly pseudonym: Pseudonym };
  readonly authClient?: AuthClient;
  readonly homeMemory?: HomeMemory;
}

export interface Games {
  readonly list: ReadonlyArray<LobbySummary>;
  readonly loading: boolean;
  /** True when the server refused, or has been away for a while, and nothing was known. */
  readonly failed: boolean;
  readonly retry: () => void;
  readonly newGame: NewGameProps;
  readonly claim: (id: LobbyId) => void;
  /** Rejects on failure, so that the confirmation can offer a retry. */
  readonly leave: (id: LobbyId) => Promise<void>;
  readonly dialogs: ReactNode;
}

interface GamesAnswer {
  readonly player: string;
  readonly list: ReadonlyArray<LobbySummary>;
  readonly failed?: boolean;
}

// Survives unmounts, so that coming back to the home shows the games at once; kept with the player they belong to.
const lastGames = new WeakMap<LobbyClient, GamesAnswer>();
const PASSING: ReadonlyArray<number | null> = [null, 502, 503, 504];
const passes = (cause: unknown) => cause instanceof LobbyClientError && PASSING.includes(cause.status);
const NONE: ReadonlyArray<LobbySummary> = [];
// The player already waited for the first answer.
const SECOND_LOOK_MS = 3_000;

/** The player's multiplayer games, and what they can do with them. */
export function useGames({ lobbyClient, getSession, authClient, homeMemory }: GamesDeps): Games {
  const navigate = useNavigate();
  const { state: auth, status: authStatus } = useAuth();
  const player = auth.status === 'loading' ? null : auth.status === 'authed' ? auth.whoami.userId : getSession().sessionId;
  const pseudonym = auth.status === 'authed' ? auth.whoami.displayName : getSession().pseudonym;
  const canSubscribe = useCanSubscribe();
  const { show: showToast } = useToast();
  const [answer, setAnswer] = useState(() => lastGames.get(lobbyClient));
  const known = answer !== undefined && answer.player === player;
  const list = known ? answer.list : NONE;
  const [asked, setAsked] = useState(0);
  const late = useLate(!known, QUIET_MS, asked);
  const [signIn, setSignIn] = useState<{ readonly open: boolean; readonly purpose?: 'create' | 'takeOver' }>({ open: false });
  const coop = useCreateOrResume({
    lobbyClient,
    getSession,
    // Safety net for a session that expired between load and tap (ADR-0083).
    onError: (cause) => {
      if (cause instanceof LobbyClientError && cause.kind === 'unauthorized') setSignIn({ open: true });
      else {
        showToast({ text: t('grids.games.createFailed'), tone: 'error' });
        // Perhaps created all the same, its answer lost.
        setAsked((n) => n + 1);
      }
    },
  });

  // ADR-0066: a signed-in player gets the games of all their devices; a guest those of this session.
  const readGames = useCallback(
    () => (authStatus === 'authed' ? lobbyClient.listMyLobbiesForUser() : lobbyClient.listMyLobbies(getSession().sessionId)),
    [lobbyClient, getSession, authStatus],
  );

  useEffect(() => {
    if (player === null) return;
    let left = false;
    const stop = keepAsking({
      ask: readGames,
      onAnswer: (found) => {
        const next = { player, list: found.map((game) => withOwnerSeated(game, pseudonym)) };
        lastGames.set(lobbyClient, next);
        if (homeMemory && authStatus === 'anon' && found.length > 0) rememberSharedGame(homeMemory);
        if (!left) setAnswer(next);
      },
      passes,
      onFailure: () => setAnswer((shown) => (shown?.player === player ? shown : { player, list: NONE, failed: true })),
      onBack: () => setAsked((n) => n + 1),
    });
    return () => { left = true; stop(); };
  }, [lobbyClient, readGames, homeMemory, authStatus, player, pseudonym, asked]);

  const claim = useCallback((id: LobbyId) => {
    // Taking a game over needs an account (ADR-0083, ADR-0098).
    if (authStatus === 'anon') return setSignIn({ open: true, purpose: 'takeOver' });
    lobbyClient.claimOwnership(id).then(
      () => navigate({ to: '/lobby/$lobbyId', params: { lobbyId: id } }),
      (error) => showToast({ text: claimRefusal(error), tone: 'error' }),
    );
  }, [lobbyClient, authStatus, navigate, showToast]);

  const leave = useCallback(
    (id: LobbyId) => lobbyClient.leaveLobby(id, authStatus === 'authed' ? undefined : getSession().sessionId)
      // The seat may be gone and only the answer lost: the list tells.
      .catch(async (failure: unknown) => {
        const tooLong = new Promise<null>((resolve) => { setTimeout(resolve, SECOND_LOOK_MS, null); });
        const games = await Promise.race([readGames(), tooLong]).catch(() => null);
        if (!games || games.some((game) => game.id === id)) throw failure;
      })
      .then(() => { if (homeMemory) forgetExpectedGame(homeMemory); })
      .finally(() => setAsked((n) => n + 1)),
    [lobbyClient, getSession, readGames, homeMemory, authStatus],
  );
  const closeOwned = () => {
    coop.dismiss();
    // Perhaps given up all the same, its answer lost.
    if (coop.startFailed) setAsked((n) => n + 1);
  };
  const retry = useCallback(() => {
    setAnswer(undefined);
    setAsked((n) => n + 1);
  }, []);

  const ownsOne = list.some((game) => game.owned && game.state !== 'COMPLETED');
  return {
    list,
    loading: !known && !late,
    failed: known ? answer.failed === true : late,
    retry,
    claim,
    leave,
    newGame: {
      // Only a confirmed guest is stopped here; the server decides for a session still loading.
      onCreate: () => (authStatus === 'anon' ? setSignIn({ open: true }) : coop.createOrResume()),
      pending: coop.pending || coop.startingNew,
      needsAccount: auth.status === 'anon' && !auth.lastName,
      locked: authStatus === 'authed' && canSubscribe && ownsOne,
    },
    dialogs: (
      <>
        <HostSignInSheet {...signIn} authClient={authClient} onClose={() => setSignIn((shown) => ({ ...shown, open: false }))} />
        <OwnedGameModal lobby={coop.ownedGame} onRejoindre={coop.rejoindre} onStartNew={coop.startNewGame} onClose={closeOwned} startingNew={coop.startingNew} failed={coop.startFailed} />
      </>
    ),
  };
}
