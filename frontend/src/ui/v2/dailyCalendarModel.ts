import type { DailySummary } from '@/application';
import type { SoloProgress } from '@/application/solo/SoloEntriesStore';

export type DayStatus = 'done' | 'progress' | 'new' | 'paywalled';

export interface DayInfo {
  readonly summary: DailySummary;
  readonly status: DayStatus;
  // Cells with content (typed ∪ locked) — drives the progress ring; done is derived from locked alone.
  readonly filled: number;
  readonly today: boolean;
  /** Letters were revealed, or the solution seen: once done, a bud rather than a flower. */
  readonly helped?: boolean;
}

export interface CalendarCell {
  readonly iso: string;
  readonly dayOfMonth: number;
}

// UTC YYYY-MM-DD — matches DailySummary.date and the server's UTC clamp.
export function isoUtcDate(d: Date): string {
  return d.toISOString().slice(0, 10);
}

// Building a formatter is far slower than using one, and the calendar formats every day on each render.
const LONG_DATE = new Intl.DateTimeFormat('fr-FR', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'UTC' });
const DAY_MONTH = new Intl.DateTimeFormat('fr-FR', { day: 'numeric', month: 'long', timeZone: 'UTC' });
const MONTH_LABEL = new Intl.DateTimeFormat('fr-FR', { month: 'long', year: 'numeric', timeZone: 'UTC' });

// "Jeudi 26 juin" from a UTC ISO date.
export function longDateFr(iso: string): string {
  const s = LONG_DATE.format(new Date(`${iso}T00:00:00Z`));
  return s.charAt(0).toUpperCase() + s.slice(1);
}

// "26 juin" from a UTC ISO date.
export function dayMonthFr(iso: string): string {
  const s = DAY_MONTH.format(new Date(`${iso}T00:00:00Z`));
  return s.replace(/^1 /, '1er ');
}

// "Juin 2026" from a YYYY-MM month key.
export function monthLabelFr(month: string): string {
  const s = MONTH_LABEL.format(new Date(`${month}-01T00:00:00Z`));
  return s.charAt(0).toUpperCase() + s.slice(1);
}

export function monthOf(iso: string): string {
  return iso.slice(0, 7);
}

function shiftMonth(month: string, delta: number): string {
  const d = new Date(`${month}-01T00:00:00Z`);
  d.setUTCMonth(d.getUTCMonth() + delta);
  return isoUtcDate(d).slice(0, 7);
}

export function prevMonth(month: string): string {
  return shiftMonth(month, -1);
}

export function nextMonth(month: string): string {
  return shiftMonth(month, 1);
}

// Monday-first weeks; null pads days outside the month.
export function monthGrid(month: string): ReadonlyArray<ReadonlyArray<CalendarCell | null>> {
  const first = new Date(`${month}-01T00:00:00Z`);
  const daysInMonth = new Date(Date.UTC(first.getUTCFullYear(), first.getUTCMonth() + 1, 0)).getUTCDate();
  const lead = (first.getUTCDay() + 6) % 7;
  const cells: Array<CalendarCell | null> = Array.from({ length: lead }, () => null);
  for (let day = 1; day <= daysInMonth; day++) {
    cells.push({ iso: `${month}-${String(day).padStart(2, '0')}`, dayOfMonth: day });
  }
  while (cells.length % 7 !== 0) cells.push(null);
  const weeks: Array<Array<CalendarCell | null>> = [];
  for (let i = 0; i < cells.length; i += 7) weeks.push(cells.slice(i, i + 7));
  return weeks;
}

// Whole-day age of an ISO date relative to today (both UTC midnight).
function daysSince(iso: string, todayIso: string): number {
  return Math.round(
    (new Date(`${todayIso}T00:00:00Z`).getTime() - new Date(`${iso}T00:00:00Z`).getTime()) / 86_400_000,
  );
}

// Newest grid the player can open and has not finished; the calendar's own statuses decide what is open.
export function pickNextDaily(days: Iterable<DayInfo>, currentPuzzleId: string): DayInfo | null {
  let next: DayInfo | null = null;
  for (const day of days) {
    const { summary, status } = day;
    if (summary.id === currentPuzzleId || status === 'done' || status === 'paywalled') continue;
    if (next === null || summary.date > next.summary.date) next = day;
  }
  return next;
}

// Visible month only, in-progress first, then unplayed, then finished, newest first — least likely to be reopened loads last.
export function derivePrefetchDates(infos: ReadonlyMap<string, DayInfo>, month: string): ReadonlyArray<string> {
  const inMonth = [...infos.values()].filter((i) => monthOf(i.summary.date) === month);
  const newestFirst = (status: DayStatus) =>
    inMonth.filter((i) => i.status === status).sort((a, b) => b.summary.date.localeCompare(a.summary.date));
  const ordered = [...newestFirst('progress'), ...newestFirst('new'), ...newestFirst('done')].filter(
    (i) => !i.today,
  );
  return [...new Set(ordered.map((i) => i.summary.date))];
}

export function deriveDayInfos(
  summaries: ReadonlyArray<DailySummary>,
  progressOf: (summaryId: string) => SoloProgress,
  todayIso: string,
  canSubscribe: boolean,
): ReadonlyMap<string, DayInfo> {
  const out = new Map<string, DayInfo>();
  for (const summary of summaries) {
    const { locked, filled, helped } = progressOf(summary.id);
    const total = summary.totalLetterCells;
    const base: DayStatus = total > 0 && locked >= total ? 'done' : filled > 0 ? 'progress' : 'new';
    // Cosmetic lock: older than 7 days, unstarted ('new' implies filled === 0), non-subscriber (ADR-0080 W5a; server enforces in W5b).
    const status: DayStatus =
      base === 'new' && canSubscribe && daysSince(summary.date, todayIso) > 7 ? 'paywalled' : base;
    out.set(summary.date, { summary, status, filled, today: summary.date === todayIso, ...(helped && { helped }) });
  }
  return out;
}
