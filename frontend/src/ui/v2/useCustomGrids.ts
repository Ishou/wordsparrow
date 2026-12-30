import { useEffect, useState } from 'react';
import type { CustomPuzzles, CustomPuzzleSettings, CustomPuzzleSummary } from '@/application';
import { useOptionalAuth } from '@/ui/components/auth';

// Survives unmounts, so that coming back to the home shows the list at once; kept with the player it belongs to.
const lastGrids = new WeakMap<CustomPuzzles, CustomGrids>();

interface CustomGrids {
  readonly player: string;
  readonly items: ReadonlyArray<CustomPuzzleSummary>;
  readonly failed?: boolean;
}

const lastMade = new WeakMap<CustomPuzzles, { readonly player: string; readonly settings: CustomPuzzleSettings }>();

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
    const madeBefore = lastMade.get(customPuzzles);
    customPuzzles.list().then(
      (items) => {
        const next = { player, items };
        // An answer asked for before a grid was made does not hold it.
        if (lastMade.get(customPuzzles) === madeBefore) lastGrids.set(customPuzzles, next);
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
  // The known list is no longer complete, but its newest grid is.
  const made = (settings: CustomPuzzleSettings) => {
    if (!customPuzzles) return;
    lastGrids.delete(customPuzzles);
    if (player !== null) lastMade.set(customPuzzles, { player, settings });
  };
  const newest = customPuzzles && lastMade.get(customPuzzles);
  return { made, lastMade: newest?.player === player ? newest?.settings : undefined, grids: known?.items ?? NONE, loading: auth?.status === 'loading' || (available && known === null), failed: known?.failed === true };
}
