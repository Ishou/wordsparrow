import { useCallback, useSyncExternalStore } from 'react';
import type { ProgressSyncService } from '@/application/progress';

/** Whether the account's progress has reached this device since the page opened; nothing to wait for without a sync or an account. */
export function useCaughtUp(service: ProgressSyncService | undefined, userId: string | null): boolean {
  const subscribe = useCallback((onChange: () => void) => service?.subscribe(onChange) ?? (() => {}), [service]);
  const read = () => !service || userId === null || service.hasCaughtUp(userId);
  return useSyncExternalStore(subscribe, read, read);
}
