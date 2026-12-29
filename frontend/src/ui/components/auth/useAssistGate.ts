import { useCapability } from '@/ui/components/billing/useCapability';
import { t } from '@/ui/i18n';
import { useOptionalAuth } from './AuthProvider';

export interface AssistGate {
  readonly reason: string;
  /** Signing in is what opens it. */
  readonly signIn: boolean;
}

// Gates the active assist affordance; reuses 'hint' capability until ADR-0099's mode→capability mapping lands.
export function useAssistGate(): AssistGate | null {
  const auth = useOptionalAuth();
  const hasAssist = useCapability('hint');
  if (!auth) return null;
  if (auth.state.status === 'loading') return { reason: t('common.loading'), signIn: false };
  if (hasAssist) return null;
  return { reason: t('auth.assistGate.anon'), signIn: auth.state.status === 'anon' };
}
