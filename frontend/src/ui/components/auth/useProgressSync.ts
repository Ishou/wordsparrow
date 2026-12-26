import { useEffect } from 'react';
import type { ProgressSyncService } from '@/application/progress';
import { useOptionalAuth } from './AuthProvider';

// Tells the sync engine who is signed in and when to run (ADR-0126 §4).
export function useProgressSync(service: ProgressSyncService | undefined): void {
  const auth = useOptionalAuth();
  const state = auth?.state;
  const userId = state?.status === 'authed' ? state.whoami.userId : undefined;

  useEffect(() => {
    if (!service) return;
    service.setAccount(userId ?? null);
    // Offline: whatever is left goes with the next sync.
    if (userId !== undefined) void service.sync().catch(() => {});
  }, [service, userId]);

  // Flush pending debounced pushes on tab hide/close so an edit within the debounce window survives; visibilitychange covers mobile backgrounding where pagehide is unreliable.
  useEffect(() => {
    if (!service) return;
    const flush = (): void => service.flushPending();
    const resume = (): void => void service.sync().catch(() => {});
    const onVisibility = (): void => {
      if (document.visibilityState === 'hidden') flush();
      else resume();
    };
    window.addEventListener('pagehide', flush);
    window.addEventListener('online', resume);
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      window.removeEventListener('pagehide', flush);
      window.removeEventListener('online', resume);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [service]);
}
