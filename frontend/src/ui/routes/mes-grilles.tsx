import { createRoute, redirect } from '@tanstack/react-router';
import { AuthoredPuzzleError, type AuthoredPuzzles } from '@/application';
import { GridError } from '@/ui/authored/GridError';
import { takeOver } from '@/ui/authored/justMade';
import { MadeGridScreen } from '@/ui/authored/MadeGridScreen';
import { MyGridsScreen } from '@/ui/authored/MyGridsScreen';
import { WaitingScreen } from '@/ui/authored/WaitingScreen';
import { noindexHead } from '@/ui/seo';
import { t } from '@/ui/i18n';
import { Route as AppLayoutRoute } from './app-layout';

export const MyGridsRoute = createRoute({
  getParentRoute: () => AppLayoutRoute,
  path: 'mes-grilles',
  component: function MyGrids() {
    const { authoredPuzzles, authoredMakings, authClient } = MyGridsRoute.useRouteContext();
    return <MyGridsScreen authoredPuzzles={authoredPuzzles} authoredMakings={authoredMakings} authClient={authClient} />;
  },
  head: () => noindexHead(t('seo.noindex.mine.title'), t('seo.noindex.authored.description')),
});

const nobodys = (error: unknown): [] => {
  if (error instanceof AuthoredPuzzleError && error.kind === 'signed-out') return [];
  throw error;
};

async function load(authoredPuzzles: AuthoredPuzzles, puzzleId: string) {
  const [puzzle, grids] = await Promise.all([authoredPuzzles.open(puzzleId), authoredPuzzles.list().catch(nobodys)]);
  const mine = grids.find(({ id }) => id === puzzleId);
  if (!mine) throw redirect({ to: '/pour-toi/$puzzleId', params: { puzzleId }, replace: true });
  return { puzzle, entries: mine.entries };
}

export const MadeGridRoute = createRoute({
  getParentRoute: () => AppLayoutRoute,
  path: 'mes-grilles/$puzzleId',
  // Kept in memory, the words would show again to the next player of a shared browser.
  gcTime: 0,
  loader: ({ context: { authoredPuzzles }, params: { puzzleId } }) => takeOver(puzzleId) ?? load(authoredPuzzles!, puzzleId),
  component: function MadeGrid() {
    const { authoredPuzzles, authoredDrafts, authClient, analytics } = MadeGridRoute.useRouteContext();
    const { puzzle, entries } = MadeGridRoute.useLoaderData();
    return <MadeGridScreen key={puzzle.id} puzzle={puzzle} entries={entries} authoredPuzzles={authoredPuzzles} authoredDrafts={authoredDrafts} authClient={authClient} analytics={analytics} />;
  },
  pendingComponent: () => <WaitingScreen title={t('authored.made.opening')} />,
  pendingMs: 0,
  pendingMinMs: 0,
  errorComponent: ({ error }) => <GridError error={error} goneText={t('authored.made.gone')} />,
  head: () => noindexHead(t('seo.noindex.made.title'), t('seo.noindex.authored.description')),
});
