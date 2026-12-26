import { useEffect, useRef, useState } from 'react';
import type { GridChange, ProgressSyncService } from '@/application/progress';

/** Calls back when a sync or another tab has changed the grid on screen (ADR-0126 §1). */
export function useStoredProgress(
  service: ProgressSyncService | undefined,
  puzzleId: string,
  onChanged: (change: GridChange) => void,
): void {
  const latest = useRef(onChanged);
  latest.current = onChanged;
  const [changeAtMount] = useState(() => service?.getLastChange(puzzleId));

  useEffect(() => {
    if (service === undefined) return;
    // A sync may have ended between the first render and this subscription; replay the real change, not a guess.
    const missed = service.getLastChange(puzzleId);
    if (missed !== undefined && missed !== changeAtMount) latest.current(missed);
    return service.subscribe((changes) => {
      const change = changes.find((c) => c.puzzleId === puzzleId);
      if (change !== undefined) latest.current(change);
    });
  }, [service, puzzleId, changeAtMount]);
}
