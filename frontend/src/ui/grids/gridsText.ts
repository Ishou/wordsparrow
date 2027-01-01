import { t } from '@/ui/i18n';
import { longDateFr, monthLabelFr } from '@/ui/v2/dailyCalendarModel';

const DAY_MS = 86_400_000;

const atMidnight = (iso: string): Date => new Date(`${iso}T00:00:00Z`);

const RECENT_MS = 300 * DAY_MS;

/** "Samedi 26 décembre", with the year once the same date may soon come round again. */
export function fullDay(iso: string, todayIso: string): string {
  const old = atMidnight(todayIso).getTime() - atMidnight(iso).getTime() > RECENT_MS;
  return old ? `${longDateFr(iso)} ${iso.slice(0, 4)}` : longDateFr(iso);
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
