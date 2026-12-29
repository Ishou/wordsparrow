import { useOptionalAuth } from '@/ui/components/auth';

export function usePlayerId(): string | undefined {
  const session = useOptionalAuth()?.state;
  return session?.status === 'authed' ? session.whoami.userId : undefined;
}

/** Whether the session is over: a name left over means that it could not be checked. */
export function useSignedOut(): boolean {
  const session = useOptionalAuth()?.state;
  return session?.status === 'anon' && typeof session.lastName !== 'string';
}
