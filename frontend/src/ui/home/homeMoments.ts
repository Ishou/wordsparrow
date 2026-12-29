import { useEffect, useRef } from 'react';
import type { HomeMemory } from '@/application/session/HomeMemory';

const OVER_MS = 10_000;
const FLOURISH = ['wsBodyIn', 'wsFlowerIn', 'wsBirdIn'];

const flourish = () => (document.getAnimations?.() ?? []).filter((animation) => FLOURISH.includes((animation as CSSAnimation).animationName));

function alreadyShown(): number {
  if (!document.querySelector('[data-bird]')) return 0;
  const flight = flourish().find((animation) => (animation as CSSAnimation).animationName === 'wsBirdIn');
  return flight ? Number(flight.currentTime) : OVER_MS;
}

/** Called as the app takes the place of the prerendered page: its flourish goes on from where it is. index.html decides whether there is one. */
export function joinArrival(): void {
  const { dataset, style } = document.documentElement;
  if (dataset.arrival !== undefined) style.setProperty('--arrived-for', `${Math.round(alreadyShown())}ms`);
}

/** Ends the flourish with its last animation; leaving the home cancels them all, which ends it too. */
export function useArrivalEnd(): void {
  useEffect(() => {
    const { dataset, style } = document.documentElement;
    if (dataset.arrival === undefined) return;
    const end = () => {
      delete dataset.arrival;
      style.removeProperty('--arrived-for');
    };
    // Two frames: the animations of a page just drawn have not started before.
    requestAnimationFrame(() => requestAnimationFrame(() => void Promise.allSettled(flourish().map((animation) => animation.finished)).then(end)));
  }, []);
}

/** True for the first home that shows today's grid finished, unless it comes in with its flourish; `finished` is absent until it is known. */
export function useBloom(finished: boolean | undefined, todayIso: string, homeMemory?: HomeMemory): boolean {
  const blooms = useRef<boolean | null>(null);
  if (blooms.current === null && finished !== undefined) {
    blooms.current = finished && homeMemory !== undefined && homeMemory.load()?.bloomed !== todayIso && document.documentElement.dataset.arrival === undefined;
  }
  useEffect(() => {
    if (finished && homeMemory?.load()?.bloomed !== todayIso) homeMemory?.remember({ bloomed: todayIso });
  }, [finished, todayIso, homeMemory]);
  return blooms.current === true;
}
