import { useEffect } from 'react';
import { createRoute, useNavigate, useRouter } from '@tanstack/react-router';
import { rememberOpened } from '@/application/session/HomeMemory';
import { type Puzzle } from '@/domain';
// Sanctioned app→module bridge (ADR-0072).
import { PlayScreen } from '@/ui/play/PlayScreen';
import { gridTitle } from '@/ui/home/homeModel';
import { NoticePage } from '@/ui/page/NoticePage';
import { loadClueFont } from '@/ui/components/grid/loadClueFont';
import { PlayWaiting } from '@/ui/play/PlayWaiting';
import { isoUtcDate } from '@/ui/v2/dailyCalendarModel';
import { INDEXABLE_ROUTES, SITE_BASE_URL, breadcrumbJsonLd, gameJsonLd, indexableHead } from '@/ui/seo';
import { t } from '@/ui/i18n';
import { Route as AppLayoutRoute } from './app-layout';

// No puzzle: the daily isn't generated yet (ADR-0042 → 404), or plain `pnpm dev` has no grid-api (run `pnpm dev:preview` for MSW).
function PlayUnavailable() {
  const navigate = useNavigate();
  return <NoticePage title={t('route.play.unavailable.title')} text={t('route.play.unavailable.body')} action={{ label: t('route.play.unavailable.cta'), onClick: () => void navigate({ to: '/grilles' }) }} />;
}

// Thrown = transient failure (network/5xx/SW status-0), not the worker-not-ready 404 that maps to null.
function PlayLoadError() {
  const router = useRouter();
  return <NoticePage title={t('route.play.loadError.title')} text={t('route.play.loadError.body')} action={{ label: t('common.retry'), onClick: () => void router.invalidate() }} />;
}

function PlayRouteComponent() {
  const puzzle = Route.useLoaderData() as Puzzle | null;
  const { puzzleRepository, puzzleSolver, customPuzzles, dailySolutions, soloEntriesStore, gridPlaces, soundPlayer, soundStore, displayStore, skipFilledStore, vibration, surveyClient, analytics, progressSyncService, authClient, homeMemory } = Route.useRouteContext();
  const { date } = Route.useSearch();
  useEffect(() => {
    if (puzzle && homeMemory) rememberOpened(homeMemory, puzzle, date);
  }, [puzzle, homeMemory, date]);
  if (!puzzle) return <PlayUnavailable />;
  // Keyed: moving straight to another grid must not carry over the timer, entries or win state.
  return <PlayScreen key={puzzle.id} puzzle={puzzle} date={date} puzzleRepository={puzzleRepository} puzzleSolver={puzzleSolver} customPuzzles={customPuzzles} dailySolutions={dailySolutions} soloEntriesStore={soloEntriesStore} gridPlaces={gridPlaces} soundPlayer={soundPlayer} soundStore={soundStore} displayStore={displayStore} skipFilledStore={skipFilledStore} vibration={vibration} surveyClient={surveyClient} reportSurface={puzzle.custom ? 'solo' : 'daily'} analytics={analytics} progressSyncService={progressSyncService} authClient={authClient} />;
}

const PLAY_TITLE = INDEXABLE_ROUTES.find((x) => x.path === '/play')!.title;

// Non-grid placeholder during the daily loader; also the prerendered /play body, so the static HTML bakes no grid to flicker.
function PlayPending() {
  const { date, grille } = Route.useSearch();
  const today = isoUtcDate(new Date());
  // head() runs only after the loader resolves; React 19 hoists this <title> so the prerender hang pass + crawlers see one.
  return (
    <>
      <title>{PLAY_TITLE}</title>
      <PlayWaiting text={t('route.play.pending.text')} title={grille === undefined ? gridTitle(date ?? today, today) : undefined} />
    </>
  );
}

const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;
const PUZZLE_ID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;

const parseSearch = ({ date, grille }: Record<string, unknown>): { date?: string; grille?: string } => {
  if (typeof grille === 'string' && PUZZLE_ID.test(grille)) return { grille };
  return typeof date === 'string' && ISO_DATE.test(date) ? { date } : {};
};

export const Route = createRoute({
  getParentRoute: () => AppLayoutRoute,
  path: 'play',
  // `?date=YYYY-MM-DD` opens that day's grid, `?grille=<id>` a custom one (ADR-0128); anything else is today's.
  validateSearch: parseSearch,
  loaderDeps: ({ search }) => parseSearch({ ...search }),
  loader: async ({ context, deps }): Promise<Puzzle | null> => {
    loadClueFont();
    const puzzle = deps.grille ? await context.puzzleRepository.fetchById(deps.grille) : await context.puzzleRepository.fetchDaily(deps.date);
    // Not awaited: the grid opens on what the device holds, and the account's changes land in it (ADR-0126 §1).
    void context.progressSyncService?.sync().catch(() => {});
    return puzzle;
  },
  // Long enough for a touch-triggered preload to serve the tap that follows it.
  staleTime: 10_000,
  component: PlayRouteComponent,
  pendingComponent: PlayPending,
  // Show the placeholder immediately so first client render matches the prerendered body (no blank frame, no grid flash).
  pendingMs: 0,
  // Without this the router holds the placeholder for half a second even when the grid is ready.
  pendingMinMs: 0,
  errorComponent: PlayLoadError,
  head: () => {
    const r = INDEXABLE_ROUTES.find((x) => x.path === '/play')!;
    return {
      ...indexableHead('/play'),
      scripts: [
        {
          type: 'application/ld+json',
          children: breadcrumbJsonLd([
            { name: t('seo.breadcrumb.accueil'), item: `${SITE_BASE_URL}/` },
            { name: r.title, item: `${SITE_BASE_URL}/play` },
          ]),
        },
        {
          type: 'application/ld+json',
          children: gameJsonLd({
            name: t('seo.play.game.name'),
            description: t('seo.play.game.description'),
            url: `${SITE_BASE_URL}/play`,
          }),
        },
      ],
    };
  },
});
