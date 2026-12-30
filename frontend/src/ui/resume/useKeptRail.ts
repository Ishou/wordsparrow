import { useLayoutEffect, useRef } from 'react';
import { useRouter, type AnyRouter } from '@tanstack/react-router';
import { keyOf } from '@/ui/lib/pageMoves';

interface Kept {
  readonly left: number;
  readonly order: string;
}

// Kept until the site is closed, one per visit of the page.
const rails = new WeakMap<AnyRouter, Map<string, Kept>>();

/** Where a row was left when the player went on, found again on the way back unless its `order` changed; an empty one is not there yet. */
export function useKeptRail<T extends HTMLElement>(order: string) {
  const router = useRouter();
  const rail = useRef<T>(null);
  const visit = useRef('');
  const there = order !== '';
  useLayoutEffect(() => {
    visit.current = keyOf(router.state.location) ?? '';
    if (!rails.has(router)) rails.set(router, new Map());
    const kept = rails.get(router)!.get(visit.current);
    if (there && rail.current && kept?.order === order) rail.current.scrollLeft = kept.left;
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once, when the row comes: a later change of order moves nothing
  }, [router, there]);
  const keep = () => { if (there && rail.current) rails.get(router)?.set(visit.current, { left: rail.current.scrollLeft, order }); };
  return { rail, keep };
}
