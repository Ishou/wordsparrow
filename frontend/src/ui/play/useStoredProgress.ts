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
  const [revisionShown] = useState(() => service?.getRevision() ?? 0);

  useEffect(() => {
    if (service === undefined) return;
    // A sync may have ended between the first render and this subscription.
    if (service.getRevision() !== revisionShown) latest.current({ puzzleId, restarted: false });
    return service.subscribe((changes) => {
      const change = changes.find((c) => c.puzzleId === puzzleId);
      if (change !== undefined) latest.current(change);
    });
  }, [service, puzzleId, revisionShown]);
}
