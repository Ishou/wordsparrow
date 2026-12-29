import { useOptionalAuth } from '@/ui/components/auth';

export function usePlayerId(): string | undefined {
  const session = useOptionalAuth()?.state;
  return session?.status === 'authed' ? session.whoami.userId : undefined;
}
