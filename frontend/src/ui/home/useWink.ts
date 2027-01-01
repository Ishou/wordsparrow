import { useEffect, useState, type RefObject } from 'react';
import { play, reducedMotion, type Frame } from '@/ui/lib/motion';
import { inTheOpen, useTouched } from '@/ui/lib/useTouched';

type Hour = 'matin' | 'apresMidi' | 'soir' | 'nuit';
// How the sun or the moon answers, by the hour: the square swells, turns by a quarter, bows or rocks.
const BODY: Readonly<Record<Hour, ReadonlyArray<Frame>>> = {
  matin: [{ transform: 'scale(1)' }, { transform: 'scale(1.14)', offset: 0.3 }, { transform: 'scale(1)' }],
  apresMidi: [{ transform: 'rotate(0deg)' }, { transform: 'rotate(90deg)' }],
  soir: [{ transform: 'translateY(0)' }, { transform: 'translateY(9px)', offset: 0.35 }, { transform: 'translateY(0)' }],
  nuit: [0, -14, 11, -7, 4, 0].map((degrees) => ({ transform: `rotate(${degrees}deg)`, easing: 'linear' })),
};
const DOZES: ReadonlyArray<Frame> = [{ opacity: 0 }, { opacity: 1, offset: 0.2 }, { opacity: 1, offset: 0.7, easing: 'part' }, { opacity: 0 }];
const hourShown = (): Hour => { const { ambiance = '' } = document.documentElement.dataset; return ambiance in BODY ? (ambiance as Hour) : 'apresMidi'; };
// Radius of the drawing over the width of its square: the halo of the moon, the smallest of the four.
const REACH = 42 / 130;

/** Within the halo, and only where something may move. */
function touches(body: Element, { clientX, clientY }: PointerEvent): boolean {
  const { left, top, width } = body.getBoundingClientRect();
  return !reducedMotion() && Math.hypot(clientX - left - width / 2, clientY - top - width / 2) < width * REACH && inTheOpen(body, clientX, clientY);
}

/** The hour while the body answers a touch. */
export function useWink(ref: RefObject<SVGSVGElement | null>): Hour | null {
  const [winking, setWinking] = useState<Hour | null>(null);
  useTouched(ref, touches, () => setWinking((answering) => answering ?? hourShown()));
  useEffect(() => {
    if (!winking) return;
    const parts = [...(ref.current?.querySelectorAll<SVGElement>('[data-wink]') ?? [])];
    const moves = parts.map((part) => play(part, 'wink', part.dataset.wink === 'body' ? BODY[winking] : DOZES, { duration: 'fete' })?.finished);
    void Promise.allSettled(moves).then(() => setWinking(null));
  }, [winking, ref]);
  return winking;
}
