import { useEffect, useState, type RefObject } from 'react';
import { play, reducedMotion, type Frame } from '@/ui/lib/motion';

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
// A finger that moved further was selecting, scrolling or moving a grid.
const STILL_PX = 10;
const CONTROL = 'a, button, input, select, textarea, label, summary, [role]:not([role=presentation])';

/** Whether a press lands on the body where nothing but the sky lies: it stands behind the page, which receives every press. */
function touches(body: Element, { clientX, clientY }: PointerEvent): boolean {
  const { left, top, width } = body.getBoundingClientRect();
  if (Math.hypot(clientX - left - width / 2, clientY - top - width / 2) >= width * REACH) return false;
  if (body.checkVisibility?.({ opacityProperty: true }) === false) return false;
  const above = document.elementsFromPoint(clientX, clientY);
  const under = above.findIndex((element) => element.contains(body));
  // Nothing is found where the body has scrolled out of the window; an open dialog, or a sky that is changing, leaves the press to the root.
  if (under < 0 || above[0] === document.documentElement) return false;
  return above.slice(0, under)
    .every((element) => !element.closest(CONTROL) && getComputedStyle(element).backgroundColor === 'rgba(0, 0, 0, 0)');
}

/** A surprise, never a control: listens without taking the press; the hour while the body answers. */
export function useWink(ref: RefObject<SVGSVGElement | null>): Hour | null {
  const [winking, setWinking] = useState<Hour | null>(null);
  useEffect(() => {
    let down: PointerEvent | null = null;
    // Judged as it comes down: by the time it is released, the press may have closed the dialog over the sky.
    const onPointerDown = (event: PointerEvent) => {
      down = event.button === 0 && ref.current && !reducedMotion() && touches(ref.current, event) ? event : null;
    };
    const onPointerUp = ({ clientX, clientY }: PointerEvent) => {
      if (down && Math.hypot(clientX - down.clientX, clientY - down.clientY) <= STILL_PX) setWinking((answering) => answering ?? hourShown());
      down = null;
    };
    document.addEventListener('pointerdown', onPointerDown, { capture: true, passive: true });
    document.addEventListener('pointerup', onPointerUp, { passive: true });
    return () => {
      document.removeEventListener('pointerdown', onPointerDown, { capture: true });
      document.removeEventListener('pointerup', onPointerUp);
    };
  }, [ref]);
  useEffect(() => {
    if (!winking) return;
    const parts = [...(ref.current?.querySelectorAll<SVGElement>('[data-wink]') ?? [])];
    const moves = parts.map((part) => play(part, 'wink', part.dataset.wink === 'body' ? BODY[winking] : DOZES, { duration: 'fete' })?.finished);
    void Promise.allSettled(moves).then(() => setWinking(null));
  }, [winking, ref]);
  return winking;
}
