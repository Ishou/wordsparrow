import { createRoute, useNavigate, useRouter } from '@tanstack/react-router';
import { css } from 'styled-system/css';
import { type Puzzle } from '@/domain';
// Sanctioned app→module bridge (ADR-0072).
import { PlayScreen } from '@/ui/play/PlayScreen';
import { NoticePage } from '@/ui/page/NoticePage';
import { AppShell } from '@/ui/v2/AppShell';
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
  const { puzzleRepository, puzzleSolver, customPuzzles, soloEntriesStore, soundPlayer, soundStore, skipFilledStore, surveyClient, analytics, progressSyncService } = Route.useRouteContext();
  if (!puzzle) return <PlayUnavailable />;
  // Keyed: moving straight to another grid must not carry over the timer, entries or win state.
  return <PlayScreen key={puzzle.id} puzzle={puzzle} puzzleRepository={puzzleRepository} puzzleSolver={puzzleSolver} customPuzzles={customPuzzles} soloEntriesStore={soloEntriesStore} soundPlayer={soundPlayer} soundStore={soundStore} skipFilledStore={skipFilledStore} surveyClient={surveyClient} reportSurface={puzzle.custom ? 'solo' : 'daily'} analytics={analytics} progressSyncService={progressSyncService} />;
}

const pendingCss = css({
  flex: 1,
  display: 'flex',
  alignItems: 'center',
  justifyContent: 'center',
  fontFamily: 'wsUi',
  fontWeight: 'semibold',
  fontSize: '14px',
  color: 'ws.khaki',
  opacity: 0.7,
});

const PLAY_TITLE = INDEXABLE_ROUTES.find((x) => x.path === '/play')!.title;

// Non-grid placeholder during the daily loader; also the prerendered /play body, so the static HTML bakes no grid to flicker.
function PlayPending() {
  // head() runs only after the loader resolves; React 19 hoists this <title> so the prerender hang pass + crawlers see one.
  return (
    <AppShell variant="flow">
      <title>{PLAY_TITLE}</title>
      <div className={pendingCss} role="status" aria-busy="true" aria-label={t('route.play.pending.aria')}>
        {t('route.play.pending.text')}
      </div>
    </AppShell>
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
