import { useCallback, useEffect, useState, type ReactNode } from 'react';
import { useNavigate } from '@tanstack/react-router';
import type { AuthClient } from '@/application/auth';
import { LobbyClientError, type LobbyClient, type LobbySummary } from '@/application/game';
import { forgetGame, rememberSharedGame, type HomeMemory } from '@/application/session/HomeMemory';
import type { LobbyId, Pseudonym, SessionId } from '@/domain/game';
import { useAuth } from '@/ui/components/auth';
import { useToast } from '@/ui/components/primitives';
import { HostSignInSheet } from '@/ui/home/HostSignInSheet';
import { keepAsking, QUIET_MS } from '@/ui/lib/keepAsking';
import { useLate } from '@/ui/lib/useLate';
import { claimRefusal } from '@/ui/v2/multiplayer/ClaimButton';
import { withOwnerSeated } from './gamesModel';
import { keepGames, lastGames, type GamesAnswer } from './lastGames';

export interface GamesDeps {
  readonly lobbyClient: LobbyClient;
  readonly getSession: () => { readonly sessionId: SessionId; readonly pseudonym: Pseudonym };
  readonly authClient?: AuthClient;
  readonly homeMemory?: HomeMemory;
}

export interface Games {
  /** The account, or the session of a guest, they belong to; null until it is known. */
  readonly player: string | null;
  readonly list: ReadonlyArray<LobbySummary>;
  readonly loading: boolean;
  /** True when the server refused, or has been away for a while, and nothing was known. */
  readonly failed: boolean;
  readonly retry: () => void;
  readonly claim: (id: LobbyId) => void;
  /** Rejects on failure, so that the confirmation can offer a retry. */
  readonly leave: (id: LobbyId) => Promise<void>;
  readonly dialogs: ReactNode;
}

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
  const { show: showToast } = useToast();
  const [answer, setAnswer] = useState<GamesAnswer | undefined>(() => lastGames(lobbyClient));
  const known = answer !== undefined && answer.player === player;
  const list = known ? answer.list : NONE;
  const [asked, setAsked] = useState(0);
  const late = useLate(!known, QUIET_MS, asked);
  const [signIn, setSignIn] = useState(false);
  // ADR-0066: a signed-in player gets the games of all their devices; a guest those of this session.
  const readGames = useCallback(
    () => (authStatus === 'authed' ? lobbyClient.listMyLobbiesForUser() : lobbyClient.listMyLobbies(getSession().sessionId)),
    [lobbyClient, getSession, authStatus],
  );

  useEffect(() => {
    if (player === null) return;
    let left = false;
    let kept = lastGames(lobbyClient);
    const stop = keepAsking({
      ask: readGames,
      onAnswer: (found) => {
        const next = { player, list: found.map((game) => withOwnerSeated(game, pseudonym)) };
        // An answer that comes once a game is open does not know what was played in it.
        if (left && lastGames(lobbyClient) !== kept) return;
        keepGames(lobbyClient, next);
        kept = next;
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
    if (authStatus === 'anon') return setSignIn(true);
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
      .then(() => { if (homeMemory) forgetGame(homeMemory, id); })
      .finally(() => setAsked((n) => n + 1)),
    [lobbyClient, getSession, readGames, homeMemory, authStatus],
  );
  const retry = useCallback(() => {
    setAnswer(undefined);
    setAsked((n) => n + 1);
  }, []);

  return {
    player,
    list,
    loading: !known && !late,
    failed: known ? answer.failed === true : late,
    retry,
    claim,
    leave,
    dialogs: <HostSignInSheet open={signIn} purpose="takeOver" authClient={authClient} onClose={() => setSignIn(false)} />,
  };
}
