import { createRoute } from '@tanstack/react-router';
import { MyGridsScreen } from '@/ui/authored/MyGridsScreen';
import { noindexHead } from '@/ui/seo';
import { t } from '@/ui/i18n';
import { Route as AppLayoutRoute } from './app-layout';

export const MyGridsRoute = createRoute({
  getParentRoute: () => AppLayoutRoute,
  path: 'mes-grilles',
  component: function MyGrids() {
    const { authoredPuzzles, authClient } = MyGridsRoute.useRouteContext();
    return <MyGridsScreen authoredPuzzles={authoredPuzzles} authClient={authClient} />;
  },
  head: () => noindexHead(t('seo.noindex.mine.title'), t('seo.noindex.authored.description')),
});
