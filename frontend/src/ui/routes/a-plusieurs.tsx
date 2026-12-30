import { createRoute } from '@tanstack/react-router';
import { TogetherPage } from '@/ui/home/TogetherPage';
import { noindexHead } from '@/ui/seo';
import { t } from '@/ui/i18n';
import { Route as AppLayoutRoute } from './app-layout';

function TogetherRoute() {
  const { lobbyClient, getSession, authClient } = Route.useRouteContext();
  return <TogetherPage lobbyClient={lobbyClient} getSession={getSession} authClient={authClient} />;
}

export const Route = createRoute({
  getParentRoute: () => AppLayoutRoute,
  path: 'a-plusieurs',
  component: TogetherRoute,
  head: () => noindexHead(t('seo.noindex.together.title'), t('seo.noindex.together.description')),
});
