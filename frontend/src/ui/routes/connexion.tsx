import { useEffect, useRef } from 'react';
import { createRoute, useCanGoBack, useNavigate, useRouter } from '@tanstack/react-router';
// Sanctioned app→module bridge (ADR-0072).
import { ConnexionScreen } from '@/ui/v2/ConnexionScreen';
import { useAuth } from '@/ui/components/auth';
import { noindexHead } from '@/ui/seo';
import { t } from '@/ui/i18n';
import { Route as AppLayoutRoute } from './app-layout';

function Leave({ onLeave }: { readonly onLeave: () => void }) {
  useEffect(onLeave, [onLeave]);
  return null;
}

function ConnexionRouteComponent() {
  const { returnTo = '/' } = Route.useSearch();
  const { status } = useAuth();
  const router = useRouter();
  const navigate = useNavigate();
  const canGoBack = useCanGoBack();
  const left = useRef(false);
  // The page that opened this one is `returnTo`: going back to it leaves no sign-in page behind, which would send the next way back here.
  const leave = () => {
    if (left.current) return;
    left.current = true;
    if (canGoBack) router.history.back();
    else void navigate({ to: returnTo, replace: true });
  };
  // Withhold the form until the first answer, or a signed-in visitor would see it flash.
  if (status === 'loading') return null;
  if (status === 'authed') return <Leave onLeave={leave} />;
  return <ConnexionScreen onSignedIn={leave} />;
}

export const Route = createRoute({
  getParentRoute: () => AppLayoutRoute,
  path: 'connexion',
  // `?returnTo=` is honoured only for same-origin internal paths so a crafted absolute URL can't open-redirect after sign-in.
  validateSearch: (search: Record<string, unknown>): { returnTo?: string } =>
    typeof search.returnTo === 'string' && search.returnTo.startsWith('/') && !search.returnTo.startsWith('//')
      ? { returnTo: search.returnTo }
      : {},
  component: ConnexionRouteComponent,
  head: () => noindexHead(t('seo.noindex.connexion.title'), t('seo.noindex.connexion.description')),
});
