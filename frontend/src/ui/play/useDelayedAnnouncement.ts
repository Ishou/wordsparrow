import { useCallback, useEffect, useRef } from 'react';
import { useAnnouncer } from '@/ui/components/a11y/Announcer';

// An open sheet hides the rest of the page from screen readers until it has gone.
const AFTER_SHEET_MS = 600;

/** Says something to screen readers once the sheet it follows has gone; the last thing only. */
export function useDelayedAnnouncement(): (text: string) => void {
  const { say } = useAnnouncer();
  const timer = useRef(0);
  useEffect(() => () => window.clearTimeout(timer.current), []);
  return useCallback((text) => {
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => say(text), AFTER_SHEET_MS);
  }, [say]);
}
