import { useEffect, useState } from 'react';

/** For a rule read at the moment of a press; a screen that changes with it needs the hooks. */
export const matches = (query: string) => typeof window !== 'undefined' && !!window.matchMedia && window.matchMedia(query).matches;

export function useMedia(query: string): boolean {
  const [is, setIs] = useState(() => matches(query));
  useEffect(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return;
    const mq = window.matchMedia(query);
    const update = () => setIs(mq.matches);
    update();
    mq.addEventListener('change', update);
    return () => mq.removeEventListener('change', update);
  }, [query]);
  return is;
}

// "Desktop" requires both ≥1024px AND pointer:fine — a large touch tablet stays on the touch layout.
export const useIsDesktop = (): boolean => useMedia('(min-width: 1024px) and (pointer: fine)');

/** A mouse or a trackpad first, whatever the width: a computer. A tablet given a mouse still says its finger first. */
export const useMouseFirst = (): boolean => useMedia('(pointer: fine)');
