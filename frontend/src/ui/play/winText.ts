import { dayTitle } from '@/ui/home/homeModel';
import { inSentence, playTime } from '@/ui/home/homeText';
import { t } from '@/ui/i18n';
import { dayMonthFr, longDateFr, type DayInfo } from '@/ui/v2/dailyCalendarModel';

const WEEK_MS = 7 * 86_400_000;
const inTheWeek = (iso: string, todayIso: string): boolean => Date.parse(todayIso) - Date.parse(iso) < WEEK_MS;

/** "Dimanche 27" this week; an older day needs its month. */
export const finishedDay = (iso: string, todayIso: string): string => (inTheWeek(iso, todayIso) ? dayTitle(iso) : longDateFr(iso));

export function nextGridLabel({ summary: { date }, status, today }: DayInfo, todayIso: string): string {
  if (today) return t(status === 'progress' ? 'play.win.next.today' : 'home.play.cta.today');
  if (inTheWeek(date, todayIso)) return t(status === 'progress' ? 'home.play.cta.finish' : 'home.play.cta.catchUp', { title: inSentence(dayTitle(date)) });
  return t(status === 'progress' ? 'play.win.next.started' : 'play.win.next', { date: dayMonthFr(date) });
}

/** `seconds` is 0 when the grid was finished without a recorded time. */
export function shareText(iso: string, seconds: number): string {
  const date = dayMonthFr(iso);
  return seconds > 0 ? t('play.win.share.text', { date, time: playTime(seconds) }) : t('play.win.share.text.noTime', { date });
}
