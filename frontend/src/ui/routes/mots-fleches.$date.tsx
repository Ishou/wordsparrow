import { createRoute, notFound } from '@tanstack/react-router';
import type { Puzzle } from '@/domain';
import { dailyPageHead, isPublishedDay } from '@/ui/seo';
import { DailyGridScreen } from '@/ui/v2/DailyGridScreen';
import { GateLoadingScreen } from '@/ui/v2/GateLoadingScreen';
import { NotFoundScreen } from '@/ui/v2/NotFoundScreen';
import { isoUtcDate } from '@/ui/v2/dailyCalendarModel';
import { Route as AppLayoutRoute } from './app-layout';

const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;

function isRealPastDate(date: string, today: string): boolean {
  return ISO_DATE.test(date) && !Number.isNaN(Date.parse(date)) && date <= today;
}

export const Route = createRoute({
  getParentRoute: () => AppLayoutRoute,
  path: 'mots-fleches/$date',
  loader: async ({ context, params }): Promise<Puzzle> => {
    // The API serves pre-generated future dailies too; their clues must not show early.
    if (!isRealPastDate(params.date, isoUtcDate(new Date()))) throw notFound();
    const puzzle = await context.puzzleRepository.fetchDaily(params.date);
    if (puzzle === null) throw notFound();
    return puzzle;
  },
  component: function DailyGridRoute() {
    const { date } = Route.useParams();
    return <DailyGridScreen date={date} today={isoUtcDate(new Date())} puzzle={Route.useLoaderData()} />;
  },
  pendingComponent: GateLoadingScreen,
  notFoundComponent: NotFoundScreen,
  head: ({ params }) =>
    isRealPastDate(params.date, isoUtcDate(new Date()))
      ? dailyPageHead(params.date, isPublishedDay(params.date, isoUtcDate(new Date())))
      : {},
});
