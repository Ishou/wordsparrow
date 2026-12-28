import { useEffect, useState } from 'react';

const SEEN_MS = 100;

/** True once `waiting` has lasted long enough for its placeholder to be seen, and from then on. */
export function useWaited(waiting: boolean): boolean {
  const [waited, setWaited] = useState(false);
  useEffect(() => {
    if (!waiting) return;
    const timer = setTimeout(() => setWaited(true), SEEN_MS);
    return () => clearTimeout(timer);
  }, [waiting]);
  return waited;
}
