import { useCallback, useEffect, useRef, useState } from 'react';
import { useNavigate } from '@tanstack/react-router';
import { LobbyClientError, type LobbyClient } from '@/application/game';
import { onDismissEntry } from '@/ui/lib/useBackDismiss';
import type { Lobby, LobbyId, Pseudonym, SessionId } from '@/domain/game';

// Shared "create a co-op game, or resume the one you already own" flow (ADR-0098 §6): a create response in IN_PROGRESS can only be a resume of the one active game you already own, so surface the modal instead of navigating.

// The game is no longer theirs: an earlier request gave it up and only its answer was lost.
const alreadyGone = (cause: unknown) => cause instanceof LobbyClientError && (cause.status === 403 || cause.status === 404);

type OwnedLobby = Lobby & { readonly id: LobbyId };

export interface UseCreateOrResumeArgs {
  readonly lobbyClient: LobbyClient;
  readonly getSession: () => { readonly sessionId: SessionId; readonly pseudonym: Pseudonym };
  // Site-specific failure handling: re-open the host sign-in sheet on a 401, toast on replay, etc.
  readonly onError?: (cause: unknown) => void;
}

export interface UseCreateOrResume {
  // Callers gate the anon → sign-in prompt upstream (ADR-0083); this runs only for a signed-in player.
  readonly createOrResume: () => void;
  readonly pending: boolean;
  // Non-null while the informational modal is open — the already-owned active game the create resolved to.
  readonly ownedGame: OwnedLobby | null;
  readonly rejoindre: () => void;
  readonly startNewGame: () => void;
  readonly dismiss: () => void;
  // The creation in flight no longer opens anything; without the subscription, the next one gets the same waiting game back.
  readonly abandon: () => void;
  // Relinquish-then-create in flight.
  readonly startingNew: boolean;
  // The old game could not be given up: said in the modal, which stays open.
  readonly startFailed: boolean;
}

export function useCreateOrResume({
  lobbyClient,
  getSession,
  onError,
}: UseCreateOrResumeArgs): UseCreateOrResume {
  const navigate = useNavigate();
  const [pending, setPending] = useState(false);
  const [ownedGame, setOwnedGame] = useState<OwnedLobby | null>(null);
  const [startingNew, setStartingNew] = useState(false);
  const [startFailed, setStartFailed] = useState(false);

  const attempt = useRef(0);
  // An answer that comes once the player has gone elsewhere must not bring them back.
  useEffect(() => () => { attempt.current += 1; }, []);

  const goToLobby = useCallback(
    (lobbyId: LobbyId) => navigate({ to: '/lobby/$lobbyId', params: { lobbyId }, replace: onDismissEntry() }),
    [navigate],
  );

  const abandon = useCallback(() => {
    attempt.current += 1;
    setPending(false);
    setStartingNew(false);
  }, []);

  const createOrResume = useCallback(() => {
    if (pending || startingNew) return;
    setPending(true);
    const mine = (attempt.current += 1);
    const { sessionId: ownerSessionId, pseudonym: ownerPseudonym } = getSession();
    lobbyClient
      .createLobby({ ownerSessionId, ownerPseudonym })
      .then(async (created) => {
        if (attempt.current !== mine) return;
        if (created.state === 'IN_PROGRESS') setOwnedGame(created);
        // Still busy until the page is there: a second press would create again.
        else await goToLobby(created.id);
        setPending(false);
      })
      .catch((cause: unknown) => {
        if (attempt.current !== mine) return;
        setPending(false);
        onError?.(cause);
      });
  }, [pending, startingNew, getSession, lobbyClient, goToLobby, onError]);

  const rejoindre = useCallback(() => {
    if (ownedGame) void goToLobby(ownedGame.id);
  }, [ownedGame, goToLobby]);

  const dismiss = useCallback(() => {
    // ADR-0098 §6: ignored mid-relinquish so a stray dismiss/Escape can't override startNewGame's pending navigation.
    if (startingNew) return;
    setStartFailed(false);
    setOwnedGame(null);
  }, [startingNew]);

  const startNewGame = useCallback(() => {
    const old = ownedGame;
    if (!old || startingNew) return;
    setStartingNew(true);
    setStartFailed(false);
    let givenUp = false;
    const mine = (attempt.current += 1);
    const { sessionId, pseudonym } = getSession();
    // ADR-0098 §6 amendment: synchronous REST relinquish frees quota BEFORE create, so create can't race the WS frame and hand back the same IN_PROGRESS game.
    lobbyClient
      .relinquishOwnership(old.id)
      .catch((cause: unknown) => { if (!alreadyGone(cause)) throw cause; })
      .then(() => { givenUp = true; })
      .then(() => (attempt.current === mine ? lobbyClient.createLobby({ ownerSessionId: sessionId, ownerPseudonym: pseudonym }) : null))
      .then(async (created) => {
        if (!created || attempt.current !== mine) return;
        // Re-check: if create still resolved to an owned IN_PROGRESS game, keep the modal open rather than navigate into a grid.
        if (created.state === 'IN_PROGRESS') setOwnedGame(created);
        else {
          await goToLobby(created.id);
          setOwnedGame(null);
        }
        setStartingNew(false);
      })
      .catch((cause: unknown) => {
        if (attempt.current !== mine) return;
        setStartingNew(false);
        // Nothing is left to resume: the next press only has to create.
        if (givenUp) setOwnedGame(null);
        if (givenUp || (cause instanceof LobbyClientError && cause.kind === 'unauthorized')) onError?.(cause);
        else setStartFailed(true);
      });
  }, [ownedGame, startingNew, getSession, lobbyClient, goToLobby, onError]);

  return { createOrResume, pending, ownedGame, rejoindre, startNewGame, dismiss, abandon, startingNew, startFailed };
}
