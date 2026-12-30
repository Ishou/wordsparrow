import { createRoute, redirect, useLocation } from '@tanstack/react-router';
// Sanctioned app→module bridge (ADR-0072).
import { GridsScreen, type GridsView } from '@/ui/grids/GridsScreen';
import { indexableHeadWithBreadcrumb, noindexHead } from '@/ui/seo';
import { t } from '@/ui/i18n';
import { Route as AppLayoutRoute } from './app-layout';

// Each page is its own route, so the prerender bakes the loading state of the right one.
const VIEW_PATHS = { 'en-cours': '/grilles/en-cours', 'a-finir': '/grilles/a-finir', multijoueur: '/grilles/multijoueur' } as const;

function viewOf(pathname: string): GridsView {
  if (pathname.startsWith(VIEW_PATHS['en-cours'])) return 'en-cours';
  if (pathname.startsWith(VIEW_PATHS['a-finir'])) return 'a-finir';
  if (pathname.startsWith(VIEW_PATHS.multijoueur)) return 'multijoueur';
  return 'calendrier';
}

function GrillesScreen() {
  const view = useLocation({ select: (location) => viewOf(location.pathname) });
  const { puzzleRepository, customPuzzles, soloEntriesStore, lobbyClient, getSession, authClient, progressSyncService, homeMemory } = AppLayoutRoute.useRouteContext();
  // Without the multiplayer adapters (flag off), neither the games nor their page are shown.
  const multiplayer = lobbyClient && getSession ? { lobbyClient, getSession, authClient, homeMemory } : undefined;
  return <GridsScreen view={view} multiplayer={multiplayer} lists={{ puzzleRepository, customPuzzles, soloEntriesStore, progressSyncService }} />;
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
    if (search.onglet === 'a-finir') throw redirect({ to: '/grilles/a-finir', replace: true });
    if (search.onglet === 'plusieurs') throw redirect({ to: '/grilles/multijoueur', replace: true });
  },
  head: () => indexableHeadWithBreadcrumb('/grilles'),
});

// The player's own: not indexed, but prerendered so that it opens on its own loading state.
export const EnCoursRoute = createRoute({
  getParentRoute: () => TabsRoute,
  path: 'grilles/en-cours',
  head: () => noindexHead(t('seo.noindex.enCours.title'), t('seo.noindex.enCours.description')),
});

// À finir / À plusieurs are personalized (your in-progress grids / your parties) — noindex, but still prerendered so each bakes its own loading skeleton.
export const AFinirRoute = createRoute({
  getParentRoute: () => TabsRoute,
  path: 'grilles/a-finir',
  head: () => noindexHead(t('seo.noindex.grillesAFinir.title'), t('seo.noindex.grillesAFinir.description')),
});

export const MultijoueurRoute = createRoute({
  getParentRoute: () => TabsRoute,
  path: 'grilles/multijoueur',
  head: () => noindexHead(t('seo.noindex.grillesMultijoueur.title'), t('seo.noindex.grillesMultijoueur.description')),
});
