import { createRoute } from '@tanstack/react-router';
import { CreateScreen } from '@/ui/authored/CreateScreen';
import { noindexHead } from '@/ui/seo';
import { t } from '@/ui/i18n';
import { Route as AppLayoutRoute } from './app-layout';

function CreateRoute() {
  const { authoredPuzzles, authoredDrafts, authoredMakings, authClient } = Route.useRouteContext();
  return <CreateScreen authoredPuzzles={authoredPuzzles} authoredDrafts={authoredDrafts} authoredMakings={authoredMakings!} authClient={authClient} />;
}

export const Route = createRoute({
  getParentRoute: () => AppLayoutRoute,
  path: 'creer',
  component: CreateRoute,
  head: () => noindexHead(t('seo.noindex.authored.title'), t('seo.noindex.authored.description')),
});
