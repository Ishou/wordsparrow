import { useEffect, useState } from 'react';
import { AuthoredPuzzleError, type AuthoredPuzzles, type AuthoredPuzzleSummary } from '@/application';
import { useOptionalAuth } from '@/ui/components/auth';
import { usePlayerId, useSignedOut } from './usePlayerId';

const NONE: readonly AuthoredPuzzleSummary[] = [];

interface Answer {
  readonly player: string;
  readonly grids: readonly AuthoredPuzzleSummary[];
  readonly status: 'ready' | 'guest' | 'failed';
  readonly before: boolean;
}

/** The grids the signed-in player made, newest first; they stay theirs after the subscription (ADR-0132 §2). Read again once none is being made. */
export function useMyGrids(authoredPuzzles: AuthoredPuzzles | undefined, beingMade = false) {
  const auth = useOptionalAuth();
  const session = auth?.state;
  const player = usePlayerId();
  const signedOut = useSignedOut();
  const [answer, setAnswer] = useState<Answer>();
  const [asked, setAsked] = useState(0);
  useEffect(() => {
    if (player === undefined || !authoredPuzzles) return;
    let left = false;
    authoredPuzzles.list().then(
      (grids) => { if (!left) setAnswer({ player, grids, status: 'ready', before: beingMade }); },
      (error: unknown) => {
        if (left) return;
        const status = error instanceof AuthoredPuzzleError && error.kind === 'signed-out' ? 'guest' : 'failed';
        // Nobody asked for a second reading: when it fails, what is on the screen stays.
        setAnswer((last) => (status === 'failed' && last?.player === player && last.status === 'ready' ? last : { player, grids: NONE, status, before: beingMade }));
      },
    );
    return () => { left = true; };
  }, [authoredPuzzles, player, asked, beingMade]);

  const known = player !== undefined && answer?.player === player ? answer : undefined;
  return {
    grids: known?.grids ?? NONE,
    status: known?.status ?? (player !== undefined || session?.status === 'loading' ? 'loading' : signedOut || !session ? 'guest' : 'failed'),
    /** Read before the grid being made was there. */
    before: known?.before ?? true,
    retry: () => {
      setAnswer(undefined);
      if (player === undefined) void auth?.refresh();
      else setAsked(asked + 1);
    },
  };
}
