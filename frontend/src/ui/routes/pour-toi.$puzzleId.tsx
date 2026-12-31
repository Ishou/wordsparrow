import { useEffect, useState } from 'react';
import { createRoute } from '@tanstack/react-router';
import { AuthoredPuzzleError } from '@/application';
import { forgetReceived, rememberReceived } from '@/application/session/HomeMemory';
import type { Puzzle } from '@/domain';
import { GridError } from '@/ui/authored/GridError';
import { ReceivedScreen } from '@/ui/authored/ReceivedScreen';
import { ReportGridSheet } from '@/ui/authored/ReportGridSheet';
import { WaitingScreen } from '@/ui/authored/WaitingScreen';
import { loadClueFont } from '@/ui/components/grid/loadClueFont';
import { PlayScreen } from '@/ui/play/PlayScreen';
import { noindexHead } from '@/ui/seo';
import { t } from '@/ui/i18n';
import { Route as AppLayoutRoute } from './app-layout';

function Received({ puzzle }: { readonly puzzle: Puzzle }) {
  const { jouer = false } = Route.useSearch();
  const { authoredPuzzles, ...context } = Route.useRouteContext();
  // Someone who comes back to their letters, or to their place, has already met the grid.
  const [playing, setPlaying] = useState(() => jouer || context.soloEntriesStore.load(puzzle.id).length > 0 || !!context.gridPlaces?.read(puzzle.id));
  const [reporting, setReporting] = useState(false);
  const { homeMemory } = context;
  useEffect(() => {
    // `jouer` is how an author opens their own grid, which they find among theirs.
    if (!playing || jouer || !homeMemory) return;
    rememberReceived(homeMemory, { id: puzzle.id, width: puzzle.width, height: puzzle.height, total: puzzle.cells.filter(({ kind }) => kind === 'letter').length });
  }, [playing, jouer, homeMemory, puzzle]);
  if (!playing) return <ReceivedScreen puzzle={puzzle} authoredPuzzles={authoredPuzzles} analytics={context.analytics} onPlay={() => setPlaying(true)} />;
  const { puzzleRepository, puzzleSolver, soloEntriesStore, gridPlaces, soundPlayer, soundStore, displayStore, skipFilledStore, vibration, analytics, progressSyncService, authClient } = context;
  return (
    <>
      <PlayScreen {...{ puzzle, puzzleRepository, puzzleSolver, soloEntriesStore, gridPlaces, soundPlayer, soundStore, displayStore, skipFilledStore, vibration, analytics, progressSyncService, authClient }} onReportGrid={() => setReporting(true)} />
      <ReportGridSheet puzzleId={puzzle.id} authoredPuzzles={authoredPuzzles} open={reporting} onClose={() => setReporting(false)} />
    </>
  );
}

export const Route = createRoute({
  getParentRoute: () => AppLayoutRoute,
  path: 'pour-toi/$puzzleId',
  validateSearch: ({ jouer }: Record<string, unknown>): { jouer?: boolean } => (jouer === true ? { jouer } : {}),
  loader: ({ context, params }): Promise<Puzzle> => {
    loadClueFont();
    return context.authoredPuzzles!.open(params.puzzleId).catch((cause: unknown) => {
      if (context.homeMemory && cause instanceof AuthoredPuzzleError && cause.kind === 'gone') forgetReceived(context.homeMemory, params.puzzleId);
      throw cause;
    });
  },
  component: function ReceivedRoute() {
    const puzzle = Route.useLoaderData();
    return <Received key={puzzle.id} puzzle={puzzle} />;
  },
  pendingComponent: () => <WaitingScreen title={t('authored.received.waiting')} />,
  pendingMs: 0,
  pendingMinMs: 0,
  errorComponent: GridError,
  head: () => noindexHead(t('seo.noindex.received.title'), t('seo.noindex.received.description')),
});
