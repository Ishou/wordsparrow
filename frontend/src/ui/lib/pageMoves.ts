import { useLayoutEffect, useRef, useState } from 'react';
import { useRouter, type AnyRouter, type HistoryState } from '@tanstack/react-router';

declare module '@tanstack/react-router' {
  interface HistoryState {
    /** Set by a finished step that gives its place to the next one: nothing else tells it from a Back without history. */
    goesOn?: boolean;
  }
}

interface Moves {
  /** The player goes on to a page that is not there yet. */
  goingOn: boolean;
  readonly heights: Map<string, number>;
}

const moves = new WeakMap<AnyRouter, Moves>();
const GIVE_UP_MS = 2000;
const TAKES_OVER = ['wheel', 'touchstart', 'keydown', 'pointerdown'] as const;

function movesOf(router: AnyRouter): Moves {
  const known = moves.get(router) ?? { goingOn: false, heights: new Map<string, number>() };
  moves.set(router, known);
  return known;
}

/** Tells a page gone on to from one gone back to, which the phone may already animate itself. */
export function watchPages(router: AnyRouter): void {
  const known = movesOf(router);
  router.history.subscribe(({ action, location }: { readonly action: { readonly type: string }; readonly location: { readonly state: HistoryState } }) => {
    known.goingOn = action.type === 'PUSH' || (action.type === 'REPLACE' && location.state.goesOn === true);
  });
  router.subscribe('onResolved', () => { known.goingOn = false; });
}

/** Whether the page drawn now comes in; false on the first load and on the way back. */
export function useArrives(): boolean {
  const router = useRouter();
  const [arrives] = useState(() => movesOf(router).goingOn);
  return arrives;
}

const keyOf = (location: { readonly state: { readonly __TSR_key?: string } } | undefined) => location?.state.__TSR_key;

/** The height a page was left at, for its own scroller; kept until the site is closed. */
export function useKeptScroll<T extends HTMLElement>() {
  const router = useRouter();
  const scroller = useRef<T>(null);
  const [height] = useState(() => movesOf(router).heights.get(keyOf(router.state.location) ?? '') ?? 0);
  useLayoutEffect(() => (scroller.current && height > 0 ? goTo(scroller.current, height) : undefined), [height]);
  const keep = (at: number) => {
    const key = keyOf(router.state.location);
    // While another page loads, this one already stands under the other's address.
    if (key && key === keyOf(router.state.resolvedLocation)) movesOf(router).heights.set(key, at);
  };
  return { scroller, height, keep };
}

/** Follows a page that is still filling up, until the player scrolls it themselves. */
function goTo(scroller: HTMLElement, height: number): () => void {
  const filling = new ResizeObserver(() => reach());
  const stop = () => {
    clearTimeout(giveUp);
    filling.disconnect();
    for (const name of TAKES_OVER) scroller.removeEventListener(name, stop);
  };
  const giveUp = setTimeout(stop, GIVE_UP_MS);
  const reach = () => {
    scroller.scrollTop = height;
    if (scroller.scrollTop >= height - 1) stop();
  };
  for (const part of scroller.children) filling.observe(part);
  for (const name of TAKES_OVER) scroller.addEventListener(name, stop, { passive: true });
  reach();
  return stop;
}
