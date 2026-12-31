import { createRoute, redirect, useLocation } from '@tanstack/react-router';
// Sanctioned app→module bridge (ADR-0072).
import { GridsScreen, type GridsView } from '@/ui/grids/GridsScreen';
import { indexableHeadWithBreadcrumb, noindexHead } from '@/ui/seo';
import { t } from '@/ui/i18n';
import { Route as AppLayoutRoute } from './app-layout';

// Each page is its own route, so the prerender bakes the loading state of the right one.

function viewOf(pathname: string): GridsView {
  return pathname.startsWith('/grilles/en-cours') ? 'en-cours' : 'calendrier';
}

function GrillesScreen() {
  const view = useLocation({ select: (location) => viewOf(location.pathname) });
  const { puzzleRepository, customPuzzles, soloEntriesStore, lobbyClient, getSession, authClient, progressSyncService, homeMemory } = AppLayoutRoute.useRouteContext();
  // Without the multiplayer adapters (flag off), neither the games nor their page are shown.
  const multiplayer = lobbyClient && getSession ? { lobbyClient, getSession, authClient, homeMemory } : undefined;
  return <GridsScreen view={view} multiplayer={multiplayer} lists={{ puzzleRepository, customPuzzles, soloEntriesStore, progressSyncService, homeMemory }} />;
}

// Pathless parent owning the screen: moving between the pages changes only the child match, so the lists are neither lost nor fetched again.
export const TabsRoute = createRoute({
  getParentRoute: () => AppLayoutRoute,
  id: 'grilles-tabs',
  component: GrillesScreen,
});

export const Route = createRoute({
  getParentRoute: () => TabsRoute,
  path: 'grilles',
  // Legacy `?onglet=a-finir|plusieurs` deep links (pre-per-tab-routes) parse then redirect to the path form.
  validateSearch: (search: Record<string, unknown>): { onglet?: 'a-finir' | 'plusieurs' } =>
    search.onglet === 'a-finir' || search.onglet === 'plusieurs' ? { onglet: search.onglet } : {},
  beforeLoad: ({ search }) => {
    if (search.onglet) throw redirect({ to: '/grilles/en-cours', replace: true });
  },
  head: () => indexableHeadWithBreadcrumb('/grilles'),
});

// The player's own: not indexed, but prerendered so that it opens on its own loading state.
export const EnCoursRoute = createRoute({
  getParentRoute: () => TabsRoute,
  path: 'grilles/en-cours',
  head: () => noindexHead(t('seo.noindex.enCours.title'), t('seo.noindex.enCours.description')),
});

const toEnCours = () => { throw redirect({ to: '/grilles/en-cours', replace: true }); };

// The two lists it replaced; `_redirects` answers a hard load.
export const AFinirRoute = createRoute({ getParentRoute: () => TabsRoute, path: 'grilles/a-finir', beforeLoad: toEnCours });
export const MultijoueurRoute = createRoute({ getParentRoute: () => TabsRoute, path: 'grilles/multijoueur', beforeLoad: toEnCours });
