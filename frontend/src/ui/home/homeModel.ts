import type { CustomPuzzleSummary } from '@/application';
import type { KeptReceived } from '@/application/session/HomeMemory';
import { longDateFr, type DayInfo } from '@/ui/v2/dailyCalendarModel';

/** `helped` is finished too, with letters revealed or the solution seen (ADR-0135). */
export type DayStatus = 'solved' | 'helped' | 'started' | 'none';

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

/** `at`: when it was last played. */
export type StartedGrid = { readonly at?: number } & (
  | { readonly kind: 'daily'; readonly date: string; readonly today?: boolean; readonly title: string; readonly pct: number }
  | { readonly kind: 'custom'; readonly puzzleId: string; /** Absent when no device told when. */ readonly playedAt?: number; readonly title: string; readonly pct: number }
);

/** Opened from a link (ADR-0132) or from a printed sheet (ADR-0136). */
export interface ReceivedGrid {
  readonly kind: 'received';
  readonly puzzleId: string;
  /** The number of its sheet. */
  readonly paper?: number;
  readonly title: string;
  readonly pct: number;
  readonly at: number;
  readonly playedAt?: number;
}

export type ResumeGrid = StartedGrid | ReceivedGrid;

export interface CatchUpGrid {
  readonly date: string;
  readonly title: string;
}

export type TodayGrid =
  | { readonly status: 'loading' | 'unavailable' | 'error' | 'none' }
  // `seconds` is null when no time was recorded.
  | { readonly status: 'started'; readonly pct: number; readonly seconds: number | null }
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
const MONTH = new Intl.DateTimeFormat('fr-FR', { month: 'long', timeZone: 'UTC' });
const DAY_MS = 86_400_000;

const utcMidnight = (iso: string): Date => new Date(`${iso}T00:00:00Z`);
export const percent = (filled: number, total: number): number => (total > 0 ? Math.round((filled / total) * 100) : 0);

/** "Samedi 26" from a UTC ISO date. */
export function dayTitle(iso: string): string {
  const date = utcMidnight(iso);
  const weekday = WEEKDAY.format(date);
  const num = date.getUTCDate();
  return `${weekday.charAt(0).toUpperCase()}${weekday.slice(1)} ${num === 1 ? '1er' : num}`;
}

/** The name of an open grid: a past one has its month, for its weekday and number alone would not tell which it is. */
export const gridTitle = (iso: string, todayIso: string): string => (iso < todayIso ? `${dayTitle(iso)} ${MONTH.format(utcMidnight(iso))}` : dayTitle(iso));

export function dayOf(iso: string, info: DayInfo | undefined, today: boolean): WeekDay {
  const date = utcMidnight(iso);
  return {
    iso,
    letter: LETTERS[date.getUTCDay()],
    num: date.getUTCDate(),
    label: longDateFr(iso),
    today,
    status: info?.status === 'done' ? (info.helped ? 'helped' : 'solved') : info?.status === 'progress' ? 'started' : 'none',
    pct: info ? percent(info.filled, info.summary.totalLetterCells) : 0,
    available: info !== undefined,
  };
}

/** The seven UTC days ending today, oldest first. */
export function deriveWeek(infos: ReadonlyMap<string, DayInfo>, todayIso: string): ReadonlyArray<WeekDay> {
  const today = utcMidnight(todayIso).getTime();
  return Array.from({ length: 7 }, (_, i) => {
    const iso = new Date(today - (6 - i) * DAY_MS).toISOString().slice(0, 10);
    return dayOf(iso, infos.get(iso), i === 6);
  });
}

export function deriveToday(total: number, { locked, filled }: GridProgress, elapsed: number): TodayGrid {
  const seconds = elapsed > 0 ? elapsed : null;
  if (total > 0 && locked >= total) return { status: 'solved', seconds };
  return filled > 0 ? { status: 'started', pct: percent(filled, total), seconds } : { status: 'none' };
}

/** Unfinished grids, last played first; a grid without a known play time counts from its own date. */
export function deriveStarted(
  days: Iterable<DayInfo>,
  customs: ReadonlyArray<CustomGridProgress>,
  todayIso: string,
  lastPlayedOf: (puzzleId: string) => number | null,
): ReadonlyArray<StartedGrid> {
  const found: Array<StartedGrid & { readonly at: number }> = [];
  for (const { summary, status, filled } of days) {
    if (status !== 'progress') continue;
    found.push({
      at: lastPlayedOf(summary.id) ?? utcMidnight(summary.date).getTime(),
      kind: 'daily', date: summary.date, ...(summary.date === todayIso && { today: true }), title: dayTitle(summary.date), pct: percent(filled, summary.totalLetterCells),
    });
  }
  for (const { grid, locked, filled } of customs) {
    if (locked >= grid.totalLetterCells) continue;
    const playedAt = lastPlayedOf(grid.id);
    found.push({
      at: playedAt ?? Date.parse(grid.createdAt),
      kind: 'custom', puzzleId: grid.id, ...(playedAt !== null && { playedAt }), title: `${grid.width} × ${grid.height}`, pct: percent(filled, grid.totalLetterCells),
    });
  }
  return found.sort((a, b) => b.at - a.at);
}

/** Grids received by link or from a sheet, begun here and unfinished. */
export function deriveReceived(
  grids: ReadonlyArray<KeptReceived>,
  progressOf: (puzzleId: string) => GridProgress,
  lastPlayedOf: (puzzleId: string) => number | null,
): ReadonlyArray<ReceivedGrid> {
  return grids.flatMap(({ id, width, height, total, paper }) => {
    const { locked, filled } = progressOf(id);
    if (filled === 0 || locked >= total) return [];
    const playedAt = lastPlayedOf(id);
    return [{ kind: 'received' as const, puzzleId: id, ...(paper !== undefined && { paper }), title: `${width} × ${height}`, pct: percent(filled, total), at: playedAt ?? 0, ...(playedAt !== null && { playedAt }) }];
  });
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
