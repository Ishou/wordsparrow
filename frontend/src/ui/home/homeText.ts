import { t } from '@/ui/i18n';

const LONG_DAY = new Intl.DateTimeFormat('fr-FR', { weekday: 'long', timeZone: 'UTC' });
const LONG_DATE = new Intl.DateTimeFormat('fr-FR', { day: 'numeric', month: 'long', timeZone: 'UTC' });
const twoDigits = (n: number): string => String(n).padStart(2, '0');

/** "Dimanche" over "27 décembre": the UTC day, like the grid it names. */
export function twoLineDate(iso: string): string {
  const date = new Date(`${iso}T00:00:00Z`);
  const weekday = LONG_DAY.format(date);
  return `${weekday.charAt(0).toUpperCase()}${weekday.slice(1)}\n${LONG_DATE.format(date).replace(/^1 /, '1er ')}`;
}

export function playTime(totalSeconds: number): string {
  const seconds = Math.floor(totalSeconds);
  if (seconds < 60) return t('home.duration.seconds', { count: seconds });
  const minutes = Math.floor(seconds / 60);
  if (minutes < 60) return t('home.duration.minutesSeconds', { minutes, seconds: twoDigits(seconds % 60) });
  return t('home.duration.hoursMinutes', { hours: Math.floor(minutes / 60), minutes: twoDigits(minutes % 60) });
}

export function waitTime(minutes: number): string {
  return minutes < 60 ? t('home.duration.minutes', { count: minutes }) : t('home.duration.hours', { count: Math.round(minutes / 60) });
}

/** "Samedi 26" inside a sentence; a size such as "11 × 11" is left alone. */
export const inSentence = (title: string): string => title.charAt(0).toLowerCase() + title.slice(1);
