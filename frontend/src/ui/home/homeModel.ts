import type { CustomPuzzleSummary } from '@/application';
import { longDateFr, type DayInfo } from '@/ui/v2/dailyCalendarModel';

export type DayStatus = 'solved' | 'started' | 'none';

export interface WeekDay {
  readonly iso: string;
  readonly letter: string;
  readonly num: number;
  readonly label: string;
  readonly today: boolean;
  readonly status: DayStatus;
  readonly pct: number;
  readonly available: boolean;
}

export type StartedGrid =
  | { readonly kind: 'daily'; readonly date: string; readonly title: string; readonly pct: number }
  | { readonly kind: 'custom'; readonly puzzleId: string; readonly title: string; readonly pct: number };

export interface CatchUpGrid {
  readonly date: string;
  readonly title: string;
}

export type TodayGrid =
  | { readonly status: 'loading' | 'unavailable' | 'error' | 'none' }
  | { readonly status: 'started'; readonly pct: number }
  // `seconds` is null when the grid was finished without a recorded time.
  | { readonly status: 'solved'; readonly seconds: number | null };

export type HomeAction =
  | { readonly kind: 'play' | 'resume' | 'none' }
  | { readonly kind: 'finish-other'; readonly grid: StartedGrid };

export interface GridProgress {
  readonly locked: number;
  readonly filled: number;
}

export interface CustomGridProgress extends GridProgress {
  readonly grid: CustomPuzzleSummary;
}

const LETTERS = ['D', 'L', 'M', 'M', 'J', 'V', 'S'] as const;
const WEEKDAY = new Intl.DateTimeFormat('fr-FR', { weekday: 'long', timeZone: 'UTC' });
const DAY_MS = 86_400_000;

const utcMidnight = (iso: string): Date => new Date(`${iso}T00:00:00Z`);
const percent = (filled: number, total: number): number => (total > 0 ? Math.round((filled / total) * 100) : 0);

/** "Samedi 26" from a UTC ISO date. */
export function dayTitle(iso: string): string {
  const date = utcMidnight(iso);
  const weekday = WEEKDAY.format(date);
  const num = date.getUTCDate();
  return `${weekday.charAt(0).toUpperCase()}${weekday.slice(1)} ${num === 1 ? '1er' : num}`;
}

/** The seven UTC days ending today, oldest first. */
export function deriveWeek(infos: ReadonlyMap<string, DayInfo>, todayIso: string): ReadonlyArray<WeekDay> {
  const today = utcMidnight(todayIso).getTime();
  return Array.from({ length: 7 }, (_, i) => {
    const date = new Date(today - (6 - i) * DAY_MS);
    const iso = date.toISOString().slice(0, 10);
    const info = infos.get(iso);
    return {
      iso,
      letter: LETTERS[date.getUTCDay()],
      num: date.getUTCDate(),
      label: longDateFr(iso),
      today: i === 6,
      status: info?.status === 'done' ? 'solved' : info?.status === 'progress' ? 'started' : 'none',
      pct: info ? percent(info.filled, info.summary.totalLetterCells) : 0,
      available: info !== undefined,
    };
  });
}

export function deriveToday(total: number, { locked, filled }: GridProgress, elapsed: number): TodayGrid {
  if (total > 0 && locked >= total) return { status: 'solved', seconds: elapsed > 0 ? elapsed : null };
  return filled > 0 ? { status: 'started', pct: percent(filled, total) } : { status: 'none' };
}

/** Unfinished grids other than today's, last played first; a grid without a known play time counts from its own date. */
export function deriveStarted(
  days: Iterable<DayInfo>,
  customs: ReadonlyArray<CustomGridProgress>,
  todayIso: string,
  lastPlayedOf: (puzzleId: string) => number | null,
): ReadonlyArray<StartedGrid> {
  const found: Array<{ readonly at: number; readonly grid: StartedGrid }> = [];
  for (const { summary, status, filled } of days) {
    if (status !== 'progress' || summary.date === todayIso) continue;
    found.push({
      at: lastPlayedOf(summary.id) ?? utcMidnight(summary.date).getTime(),
      grid: { kind: 'daily', date: summary.date, title: dayTitle(summary.date), pct: percent(filled, summary.totalLetterCells) },
    });
  }
  for (const { grid, locked, filled } of customs) {
    if (locked >= grid.totalLetterCells) continue;
    found.push({
      at: lastPlayedOf(grid.id) ?? Date.parse(grid.createdAt),
      grid: { kind: 'custom', puzzleId: grid.id, title: `${grid.width} × ${grid.height}`, pct: percent(filled, grid.totalLetterCells) },
    });
  }
  return found.sort((a, b) => b.at - a.at).map(({ grid }) => grid);
}

/** Published grids the player may open and never started, newest first; today's is the main action. */
export function deriveCatchUp(days: Iterable<DayInfo>, todayIso: string): ReadonlyArray<CatchUpGrid> {
  return [...days]
    .filter(({ status, summary }) => status === 'new' && summary.date !== todayIso)
    .map(({ summary: { date } }) => ({ date, title: dayTitle(date) }))
    .sort((a, b) => b.date.localeCompare(a.date));
}

export function deriveAction(today: TodayGrid, started: ReadonlyArray<StartedGrid>): HomeAction {
  if (today.status === 'none') return { kind: 'play' };
  if (today.status === 'started') return { kind: 'resume' };
  const canFinishOther = today.status === 'solved' || today.status === 'unavailable';
  return canFinishOther && started.length > 0 ? { kind: 'finish-other', grid: started[0] } : { kind: 'none' };
}

/** Whole minutes before the next daily opens: grids are generated days ahead and served from midnight UTC. */
export function minutesUntilNextGrid(now: Date): number {
  return Math.ceil((DAY_MS - (now.getTime() % DAY_MS)) / 60_000);
}
