import { useEffect, useEffectEvent, useMemo, useState } from 'react';
import { useNavigate } from '@tanstack/react-router';
import { rememberGames } from '@/application/session/HomeMemory';
import type { LobbyId } from '@/domain/game';
import { useAuth } from '@/ui/components/auth';
import { useToast } from '@/ui/components/primitives';
import { sortGames, type ListedGame } from '@/ui/grids/gamesModel';
import type { Games, GamesDeps } from '@/ui/grids/useGames';
import { t } from '@/ui/i18n';

// As long as a session lasts (identity): past that, whoever is there has to sign in again.
const SESSION_MS = 7 * 86_400_000;
const PRESS_MS = 8_000;

export interface ListedGames extends Pick<Games, 'loading' | 'failed'> {
  readonly list: ReadonlyArray<ListedGame>;
  /** True while these are the games of the last visit. */
  readonly last?: true;
}

/** The games to draw: those of the last visit until the server has told, and only to the player they belong to. */
export function useListedGames(games: Games, { getSession, homeMemory }: GamesDeps): ListedGames {
  const { state } = useAuth();
  const [{ kept, inSession }] = useState(() => {
    const last = homeMemory?.load()?.games?.last;
    return { kept: last, inSession: last !== undefined && Date.now() - last.since < SESSION_MS };
  });
  const lastName = state.status === 'authed' ? undefined : state.lastName;
  // Signed in last time, and nothing says otherwise yet; signing in took away the games of anybody else.
  const presumedIn = typeof lastName === 'string';
  const player = games.player ?? getSession().sessionId;
  const answered = !games.loading && !games.failed && !presumedIn;
  useEffect(() => {
    if (answered && homeMemory) rememberGames(homeMemory, player, sortGames(games.list, new Date()).current);
  }, [answered, games.list, homeMemory, player]);

  const unknown = state.status === 'loading' && lastName === undefined;
  const theirs = kept !== undefined && !unknown && (presumedIn ? inSession : kept.player === player);
  return useMemo(() => (theirs && !answered ? { list: kept.list, loading: false, failed: false, last: true } : games), [theirs, answered, kept, games]);
}

/** Takes over a game without a host. One of the last visit waits for the server: until then nobody knows who is there, nor whether it still has no host. */
export function useClaim({ list, loading, failed, last }: ListedGames, claim: Games['claim']): Games['claim'] {
  const navigate = useNavigate();
  const { show: showToast } = useToast();
  const [pressed, setPressed] = useState<LobbyId | null>(null);
  const giveUp = useEffectEvent(() => { setPressed(null); showToast({ text: t('route.lobby.error.cannotClaim'), tone: 'error' }); });
  useEffect(() => {
    if (pressed === null || !last) return;
    const tooLong = setTimeout(giveUp, PRESS_MS);
    return () => clearTimeout(tooLong);
  }, [pressed, last]);
  useEffect(() => {
    if (pressed === null || last) return;
    const answer = (then?: () => void) => { setPressed(null); then?.(); };
    // It was somebody else's.
    if (loading || failed) return answer();
    const game = list.find(({ id }) => id === pressed);
    answer(() => (game?.ownerless && game.state !== 'COMPLETED' ? claim(pressed) : void navigate({ to: '/lobby/$lobbyId', params: { lobbyId: pressed } })));
  }, [pressed, last, loading, failed, list, claim, navigate]);
  return last ? setPressed : claim;
}
