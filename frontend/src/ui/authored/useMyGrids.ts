import { useEffect, useState } from 'react';
import { AuthoredPuzzleError, type AuthoredPuzzles, type AuthoredPuzzleSummary } from '@/application';
import { useOptionalAuth } from '@/ui/components/auth';

const NONE: readonly AuthoredPuzzleSummary[] = [];

interface Answer {
  readonly player: string;
  readonly grids: readonly AuthoredPuzzleSummary[];
  readonly status: 'ready' | 'guest' | 'failed';
}

/** The grids the signed-in player made, newest first; they stay theirs after the subscription (ADR-0132 §2). */
export function useMyGrids(authoredPuzzles: AuthoredPuzzles | undefined) {
  const auth = useOptionalAuth();
  const session = auth?.state;
  const player = session?.status === 'authed' ? session.whoami.userId : undefined;
  const [answer, setAnswer] = useState<Answer>();
  const [asked, setAsked] = useState(0);
  useEffect(() => {
    if (player === undefined || !authoredPuzzles) return;
    let left = false;
    authoredPuzzles.list().then(
      (grids) => { if (!left) setAnswer({ player, grids, status: 'ready' }); },
      (error: unknown) => { if (!left) setAnswer({ player, grids: NONE, status: error instanceof AuthoredPuzzleError && error.kind === 'signed-out' ? 'guest' : 'failed' }); },
    );
    return () => { left = true; };
  }, [authoredPuzzles, player, asked]);

  const known = player !== undefined && answer?.player === player ? answer : undefined;
  // A name left over means that the session could not be checked, not that it ended.
  const signedOut = session?.status === 'anon' && typeof session.lastName === 'string' ? 'failed' : 'guest';
  return {
    grids: known?.grids ?? NONE,
    status: known?.status ?? (player !== undefined || session?.status === 'loading' ? 'loading' : signedOut),
    retry: () => {
      setAnswer(undefined);
      if (player === undefined) void auth?.refresh();
      else setAsked(asked + 1);
    },
  };
}
