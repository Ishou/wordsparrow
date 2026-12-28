import { t } from '@/ui/i18n';
import { longDateFr, monthLabelFr, monthOf } from '@/ui/v2/dailyCalendarModel';

const DAY_MS = 86_400_000;
const NO_BREAK = '\u00a0';
const format = (options: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat('fr-FR', { timeZone: 'UTC', ...options });
const SHORT_WEEKDAY = format({ weekday: 'short' });
const SHORT_MONTH = format({ month: 'short' });

const atMidnight = (iso: string): Date => new Date(`${iso}T00:00:00Z`);
const capital = (text: string): string => `${text.charAt(0).toUpperCase()}${text.slice(1)}`;
const dayNumber = (date: Date): string => (date.getUTCDate() === 1 ? '1er' : String(date.getUTCDate()));

/** "Sam. 26" within the month of today, "30 nov." before it. */
export function shortDay(iso: string, todayIso: string): string {
  const date = atMidnight(iso);
  return monthOf(iso) === monthOf(todayIso)
    ? `${capital(SHORT_WEEKDAY.format(date))}${NO_BREAK}${dayNumber(date)}`
    : `${dayNumber(date)}${NO_BREAK}${SHORT_MONTH.format(date)}`;
}

/** "Samedi 26 décembre", with the year once it is not this one. */
export function fullDay(iso: string, todayIso: string): string {
  const year = iso.slice(0, 4);
  return year === todayIso.slice(0, 4) ? longDateFr(iso) : `${longDateFr(iso)} ${year}`;
}

/** "Décembre", with the year once it is not this one. */
export function monthName(month: string, todayIso: string): string {
  const label = monthLabelFr(month);
  return month.slice(0, 4) === todayIso.slice(0, 4) ? label.replace(/ \d+$/, '') : label;
}

/** The day seven days back: older ones are kept for subscribers (ADR-0080). */
export function firstFreeDay(todayIso: string): string {
  return new Date(atMidnight(todayIso).getTime() - 7 * DAY_MS).toISOString().slice(0, 10);
}

export function finishedCount(count: number): string {
  if (count === 0) return t('grids.month.none');
  return count === 1 ? t('grids.month.one') : t('grids.month.many', { count });
}
