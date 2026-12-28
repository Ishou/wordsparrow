import { useCallback, useEffect, useState, type ReactNode } from 'react';
import { useNavigate } from '@tanstack/react-router';
import type { AuthClient } from '@/application/auth';
import { LobbyClientError, type LobbyClient, type LobbySummary } from '@/application/game';
import type { LobbyId, Pseudonym, SessionId } from '@/domain/game';
import { useAuth } from '@/ui/components/auth';
import { useCanSubscribe } from '@/ui/components/billing';
import { useCreateOrResume } from '@/ui/components/lobby/useCreateOrResume';
import { useToast } from '@/ui/components/primitives';
import { HostSignInSheet } from '@/ui/home/HostSignInSheet';
import { t } from '@/ui/i18n';
import { OwnedGameModal } from '@/ui/v2/multiplayer/OwnedGameModal';
import type { NewGameProps } from './NewGameButtons';

export interface GamesDeps {
  readonly lobbyClient: LobbyClient;
  readonly getSession: () => { readonly sessionId: SessionId; readonly pseudonym: Pseudonym };
  readonly authClient?: AuthClient;
  /** A new value asks for the list again. */
  readonly refreshKey: string;
}

export interface Games {
  readonly list: ReadonlyArray<LobbySummary>;
  readonly loading: boolean;
  readonly newGame: NewGameProps;
  readonly claim: (id: LobbyId) => void;
  /** Rejects on failure, so that the confirmation can offer a retry. */
  readonly leave: (id: LobbyId) => Promise<void>;
  readonly dialogs: ReactNode;
}

/** The player's multiplayer games, and what they can do with them. */
export function useGames({ lobbyClient, getSession, authClient, refreshKey }: GamesDeps): Games {
  const navigate = useNavigate();
  const { status: authStatus } = useAuth();
  const canSubscribe = useCanSubscribe();
  const { show: showToast } = useToast();
  const [list, setList] = useState<ReadonlyArray<LobbySummary>>([]);
  const [loading, setLoading] = useState(true);
  const [left, setLeft] = useState(0);
  const [signInOpen, setSignInOpen] = useState(false);
  const coop = useCreateOrResume({
    lobbyClient,
    getSession,
    // Safety net for a session that expired between load and tap (ADR-0083).
    onError: (cause) => {
      if (cause instanceof LobbyClientError && cause.kind === 'unauthorized') setSignInOpen(true);
      else showToast({ text: t('grids.games.createFailed'), tone: 'error' });
    },
  });

  useEffect(() => {
    if (authStatus === 'loading') return;
    let cancelled = false;
    // ADR-0066: a signed-in player gets the games of all their devices; a guest those of this session.
    const answer = authStatus === 'authed' ? lobbyClient.listMyLobbiesForUser() : lobbyClient.listMyLobbies(getSession().sessionId);
    answer
      .then((games) => { if (!cancelled) setList(games); })
      .catch(() => { if (!cancelled) setList([]); })
      .finally(() => { if (!cancelled) setLoading(false); });
    return () => { cancelled = true; };
  }, [lobbyClient, getSession, authStatus, refreshKey, left]);

  const claim = useCallback((id: LobbyId) => {
    // Taking a game over needs an account (ADR-0083, ADR-0098).
    if (authStatus === 'anon') return setSignInOpen(true);
    lobbyClient.claimOwnership(id).then(
      () => navigate({ to: '/lobby/$lobbyId', params: { lobbyId: id } }),
      () => showToast({ text: t('grids.games.claimFailed'), tone: 'error' }),
    );
  }, [lobbyClient, authStatus, navigate, showToast]);

  const leave = useCallback((id: LobbyId) => lobbyClient.leaveLobby(id).then(() => setLeft((n) => n + 1)), [lobbyClient]);

  const ownsOne = list.some((game) => game.owned && game.state !== 'COMPLETED');
  return {
    list,
    loading,
    claim,
    leave,
    newGame: {
      // Only a confirmed guest is stopped here; the server decides for a session still loading.
      onCreate: () => (authStatus === 'anon' ? setSignInOpen(true) : coop.createOrResume()),
      pending: coop.pending || coop.startingNew,
      locked: authStatus === 'authed' && canSubscribe && ownsOne,
    },
    dialogs: (
      <>
        <HostSignInSheet open={signInOpen} authClient={authClient} onClose={() => setSignInOpen(false)} />
        <OwnedGameModal lobby={coop.ownedGame} onRejoindre={coop.rejoindre} onStartNew={coop.startNewGame} onClose={coop.dismiss} startingNew={coop.startingNew} />
      </>
    ),
  };
}
