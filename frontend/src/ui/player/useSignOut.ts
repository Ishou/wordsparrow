import { useRouteContext } from '@tanstack/react-router';
import { useAnnouncer } from '@/ui/components/a11y/Announcer';
import { useAuth } from '@/ui/components/auth';
import { useToast } from '@/ui/components/primitives';
import { t } from '@/ui/i18n';

/** Signs out of this device, or of all of them; a failure is told and leaves the player signed in. */
export function useSignOut(): (everywhere: boolean) => Promise<void> {
  const { authClient, homeMemory } = useRouteContext({ from: '__root__' });
  const { refresh } = useAuth();
  const { say } = useAnnouncer();
  const { show: showToast } = useToast();
  return async (everywhere) => {
    if (!authClient) return;
    try {
      await (everywhere ? authClient.logoutAll() : authClient.logout());
      homeMemory?.clear();
      await refresh({ sessionChanged: true });
      say(everywhere ? t('v2.compte.logoutAllDone') : t('v2.compte.logoutDone'));
    } catch {
      showToast({ text: t('v2.compte.logoutFailed'), tone: 'error' });
    }
  };
}
