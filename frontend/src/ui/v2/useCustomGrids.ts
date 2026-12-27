import { useEffect, useState } from 'react';
import type { CustomPuzzles, CustomPuzzleSummary } from '@/application';
import { useOptionalAuth } from '@/ui/components/auth';

const NONE: ReadonlyArray<CustomPuzzleSummary> = [];

/** The signed-in player's custom grids, newest first; they stay theirs after the subscription ends (ADR-0080). */
export function useCustomGrids(customPuzzles: CustomPuzzles | undefined) {
  const authStatus = useOptionalAuth()?.state.status;
  const [grids, setGrids] = useState<ReadonlyArray<CustomPuzzleSummary> | null>(null);
  const available = customPuzzles !== undefined && authStatus === 'authed';

  useEffect(() => {
    if (!available) return;
    let cancelled = false;
    customPuzzles.list().then(
      (items) => {
        if (!cancelled) setGrids(items);
      },
      () => {
        if (!cancelled) setGrids(NONE);
      },
    );
    return () => {
      cancelled = true;
    };
  }, [available, customPuzzles]);

  return { grids: (available && grids) || NONE, loading: authStatus === 'loading' || (available && grids === null) };
}
