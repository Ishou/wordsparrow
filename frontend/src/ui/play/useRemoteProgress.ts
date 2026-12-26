import { useEffect, useSyncExternalStore } from 'react';
import type { ProgressSyncService } from '@/application/progress';
import { useOptionalAuth } from '@/ui/components/auth/AuthProvider';

const NEVER = () => () => {};

/** Fetches the account's progress on an already open grid; the returned number grows when a sync brought it something new (ADR-0075). */
export function useRemoteProgress(service: ProgressSyncService | undefined, puzzleId: string | undefined): number {
  const status = useOptionalAuth()?.state.status;
  useEffect(() => {
    if (puzzleId === undefined || status !== 'authed') return;
    service?.pullAndMergeOne(puzzleId).catch(() => {});
  }, [service, puzzleId, status]);
  return useSyncExternalStore(service?.subscribe ?? NEVER, () =>
    service === undefined || puzzleId === undefined ? 0 : service.getPuzzleRevision(puzzleId),
  );
}
