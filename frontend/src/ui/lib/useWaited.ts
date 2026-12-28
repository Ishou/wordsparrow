import { useEffect, useState } from 'react';

const SEEN_MS = 100;

/** True for what came after `waiting` had lasted long enough for its placeholder to be seen. */
export function useWaited(waiting: boolean): boolean {
  const [waited, setWaited] = useState(false);
  useEffect(() => {
    if (!waiting) return;
    const timer = setTimeout(() => setWaited(true), SEEN_MS);
    return () => clearTimeout(timer);
  }, [waiting]);
  return waited && !waiting;
}
