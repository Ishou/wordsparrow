import { useEffect, useState } from 'react';
import { isoUtcDate } from './dailyCalendarModel';

/** Today's UTC date, re-read whenever the page becomes visible or focused again. */
export function useTodayIso(): string {
  const [todayIso, setTodayIso] = useState(() => isoUtcDate(new Date()));
  useEffect(() => {
    const refresh = () => setTodayIso(isoUtcDate(new Date()));
    document.addEventListener('visibilitychange', refresh);
    window.addEventListener('focus', refresh);
    return () => {
      document.removeEventListener('visibilitychange', refresh);
      window.removeEventListener('focus', refresh);
    };
  }, []);
  return todayIso;
}
