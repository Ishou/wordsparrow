import { createRoute } from '@tanstack/react-router';
// Sanctioned app→module bridge (ADR-0072).
import { CustomGridScreen } from '@/ui/v2/CustomGridScreen';
import { noindexHead } from '@/ui/seo';
import { t } from '@/ui/i18n';
import { Route as AppLayoutRoute } from './app-layout';

function CustomGridRoute() {
  const { customPuzzles, authClient } = Route.useRouteContext();
  return <CustomGridScreen customPuzzles={customPuzzles} authClient={authClient} />;
}

export const Route = createRoute({
  getParentRoute: () => AppLayoutRoute,
  path: 'sur-mesure',
  component: CustomGridRoute,
  head: () => noindexHead(t('seo.noindex.surMesure.title'), t('seo.noindex.surMesure.description')),
});
