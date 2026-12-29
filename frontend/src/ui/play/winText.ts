import { dayTitle } from '@/ui/home/homeModel';
import { inSentence, playTime } from '@/ui/home/homeText';
import { t } from '@/ui/i18n';
import { dayMonthFr, longDateFr, type DayInfo } from '@/ui/v2/dailyCalendarModel';

const DAY_MS = 86_400_000;
const WEEK_MS = 7 * DAY_MS;
const inTheWeek = (iso: string, todayIso: string): boolean => Date.parse(todayIso) - Date.parse(iso) < WEEK_MS;

/** "Dimanche 27" this week; an older day needs its month. */
export const finishedDay = (iso: string, todayIso: string): string => (inTheWeek(iso, todayIso) ? dayTitle(iso) : longDateFr(iso));

export function nextGridLabel({ summary: { date }, status, today }: DayInfo, todayIso: string): string {
  if (today) return t(status === 'progress' ? 'play.win.next.today' : 'home.play.cta.today');
  if (inTheWeek(date, todayIso)) return t(status === 'progress' ? 'home.play.cta.finish' : 'home.play.cta.catchUp', { title: inSentence(dayTitle(date)) });
  return t(status === 'progress' ? 'play.win.next.started' : 'play.win.next', { date: dayMonthFr(date) });
}

/** The day of the grid to come. */
export const nextDay = (todayIso: string): Date => new Date(Date.parse(todayIso) + DAY_MS);

/** "Dimanche 27", the accessible equivalent of the bud's bare day number. */
export const nextDayLabel = (todayIso: string): string => dayTitle(nextDay(todayIso).toISOString().slice(0, 10));

/** "demain", or the hour when it opens before the player's own day ends: a grid opens at midnight UTC. */
export function nextOpening(todayIso: string, now: Date): string {
  const at = nextDay(todayIso);
  if (at.toDateString() !== now.toDateString()) return t('play.win.opens.tomorrow');
  const minutes = at.getMinutes();
  return t('play.win.opens.at', { time: `${at.getHours()} h${minutes > 0 ? ` ${String(minutes).padStart(2, '0')}` : ''}` });
}

/** `seconds` is 0 when the grid was finished without a recorded time. */
export function shareText(iso: string, seconds: number): string {
  const date = dayMonthFr(iso);
  return seconds > 0 ? t('play.win.share.text', { date, time: playTime(seconds) }) : t('play.win.share.text.noTime', { date });
}
