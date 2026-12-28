import { useEffect, useState } from 'react';
import type { CustomPuzzles, CustomPuzzleSummary } from '@/application';
import { useOptionalAuth } from '@/ui/components/auth';

// Survives unmounts, so that coming back to the home shows the list at once; kept with the player it belongs to.
const lastGrids = new WeakMap<CustomPuzzles, CustomGrids>();

interface CustomGrids {
  readonly player: string;
  readonly items: ReadonlyArray<CustomPuzzleSummary>;
  readonly failed?: boolean;
}

/** To call when a grid was created: the known list is no longer complete. */
export function forgetCustomGrids(customPuzzles: CustomPuzzles): void {
  lastGrids.delete(customPuzzles);
}

const NONE: ReadonlyArray<CustomPuzzleSummary> = [];

/** The signed-in player's custom grids, newest first; they stay theirs after the subscription ends (ADR-0080). */
export function useCustomGrids(customPuzzles: CustomPuzzles | undefined) {
  const auth = useOptionalAuth()?.state;
  const player = auth?.status === 'authed' ? auth.whoami.userId : null;
  const [answer, setAnswer] = useState<CustomGrids | undefined>(() => customPuzzles && lastGrids.get(customPuzzles));
  const available = customPuzzles !== undefined && player !== null;

  useEffect(() => {
    if (!available) return;
    let cancelled = false;
    customPuzzles.list().then(
      (items) => {
        const next = { player, items };
        lastGrids.set(customPuzzles, next);
        if (!cancelled) setAnswer(next);
      },
      () => {
        if (!cancelled) setAnswer((shown) => (shown?.player === player ? shown : { player, items: NONE, failed: true }));
      },
    );
    return () => {
      cancelled = true;
    };
  }, [available, customPuzzles, player]);

  const known = available && answer?.player === player ? answer : null;
  return { grids: known?.items ?? NONE, loading: auth?.status === 'loading' || (available && known === null), failed: known?.failed === true };
}
