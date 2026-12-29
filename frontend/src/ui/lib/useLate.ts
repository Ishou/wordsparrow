import { useEffect, useState } from 'react';

const LATE_MS = 8_000;

/** True once `waiting` has lasted too long to keep a placeholder on screen; a new `round` counts from zero. */
export function useLate(waiting: boolean, afterMs = LATE_MS, round = 0): boolean {
  const [late, setLate] = useState(false);
  useEffect(() => {
    if (!waiting) return;
    const timer = setTimeout(() => setLate(true), afterMs);
    return () => {
      clearTimeout(timer);
      setLate(false);
    };
  }, [waiting, afterMs, round]);
  return waiting && late;
}
