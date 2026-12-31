import { useEffect } from 'react';
import { createRoute, useNavigate, useRouter } from '@tanstack/react-router';
import { readPaperNumber, solverFrom, type PaperGrid } from '@/application';
import { forgetPaper, receivedOf, rememberReceived } from '@/application/session/HomeMemory';
import { loadClueFont } from '@/ui/components/grid/loadClueFont';
import { t } from '@/ui/i18n';
import { NoticePage } from '@/ui/page/NoticePage';
import { PaperNumberScreen } from '@/ui/paper/PaperNumberScreen';
import { PlayScreen } from '@/ui/play/PlayScreen';
import { PlayWaiting } from '@/ui/play/PlayWaiting';
import { noindexHead } from '@/ui/seo';
import { Route as AppLayoutRoute } from './app-layout';

const head = () => noindexHead(t('seo.shell.paper.title'), t('seo.shell.paper.description'));

/** For the address written on a printed sheet, whose QR code opens the grid itself (ADR-0136). */
export const NumberRoute = createRoute({
  getParentRoute: () => AppLayoutRoute,
  path: 'papier',
  component: PaperNumberScreen,
  head,
});

function UnknownNumber() {
  const navigate = useNavigate();
  return (
    <NoticePage
      title={t('paper.unknown.title')}
      text={t('paper.unknown.text')}
      action={{ label: t('paper.unknown.correct'), onClick: () => void navigate({ to: '/papier', replace: true }) }}
      other={{ label: t('home.play.cta.today'), onClick: () => void navigate({ to: '/play', replace: true, state: { goesOn: true } }) }}
    />
  );
}

function LoadError() {
  const router = useRouter();
  return <NoticePage title={t('route.play.loadError.title')} text={t('route.play.loadError.body')} action={{ label: t('common.retry'), onClick: () => void router.invalidate() }} />;
}

function PaperGridRoute() {
  const grid = Route.useLoaderData();
  const { homeMemory, puzzleRepository, soloEntriesStore, gridPlaces, soundPlayer, soundStore, displayStore, skipFilledStore, vibration, surveyClient, analytics, progressSyncService, authClient } = Route.useRouteContext();
  useEffect(() => {
    if (grid && homeMemory) rememberReceived(homeMemory, receivedOf(grid.puzzle));
  }, [grid, homeMemory]);
  if (!grid) return <UnknownNumber />;
  const { puzzle, solution, dailyId, solver } = grid;
  return <PlayScreen key={puzzle.id} paper={{ solution, dailyId }} puzzleSolver={solver} {...{ puzzle, puzzleRepository, soloEntriesStore, gridPlaces, soundPlayer, soundStore, displayStore, skipFilledStore, vibration, surveyClient, analytics, progressSyncService, authClient }} />;
}

export const Route = createRoute({
  getParentRoute: () => AppLayoutRoute,
  path: 'papier/$number',
  loader: async ({ context, params }) => {
    loadClueFont();
    const number = readPaperNumber(params.number);
    const grid: PaperGrid | null = number === null ? null : await context.paperGrids!.open(number);
    if (!grid && number !== null && context.homeMemory) forgetPaper(context.homeMemory, number);
    void context.progressSyncService?.sync().catch(() => {});
    // Made once: PlayScreen checks the grid again when its solver changes.
    return grid && { ...grid, solver: solverFrom(grid.solution) };
  },
  component: PaperGridRoute,
  pendingComponent: () => <PlayWaiting text={t('route.play.pending.text')} />,
  pendingMs: 0,
  pendingMinMs: 0,
  errorComponent: LoadError,
  head,
});
