import { createRoute } from '@tanstack/react-router';
import { fetchAllDailySummaries, type DailySummary } from '@/application';
import { DAILY_PAGES_FROM, dailyGridsHead, hasDailyPages, isPublishedDay } from '@/ui/seo';
import { DailyGridsScreen } from '@/ui/v2/DailyGridsScreen';
import { isoUtcDate } from '@/ui/v2/dailyCalendarModel';
import { Route as AppLayoutRoute } from './app-layout';

export const Route = createRoute({
  getParentRoute: () => AppLayoutRoute,
  path: 'mots-fleches',
  /** Null when the server does not answer. */
  loader: async ({ context }): Promise<ReadonlyArray<DailySummary> | null> => {
    const today = isoUtcDate(new Date());
    if (!hasDailyPages(today)) return [];
    const days = await fetchAllDailySummaries(context.puzzleRepository, today, undefined, DAILY_PAGES_FROM).catch(() => null);
    return days && days.filter(({ date }) => isPublishedDay(date, today));
  },
  component: function DailyGridsRoute() {
    return <DailyGridsScreen days={Route.useLoaderData()} />;
  },
  pendingComponent: () => <DailyGridsScreen />,
  pendingMs: 0,
  pendingMinMs: 0,
  // A crawler that runs the page while the server is away must not read « noindex ».
  head: ({ loaderData }) => dailyGridsHead(hasDailyPages(isoUtcDate(new Date())) && loaderData?.length !== 0),
});
