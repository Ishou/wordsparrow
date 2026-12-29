import { useEffect, useState, type RefObject } from 'react';
import { play, reducedMotion, type Frame } from '@/ui/lib/motion';

// How each part of a body answers, by its `data-wink`.
const WINKS: Readonly<Record<string, ReadonlyArray<Frame>>> = {
  turns: [{ transform: 'rotate(0deg)' }, { transform: 'rotate(360deg)' }],
  swells: [{ transform: 'scale(1)' }, { transform: 'scale(1.14)', offset: 0.3 }, { transform: 'scale(1)' }],
  bows: [{ transform: 'translateY(0)' }, { transform: 'translateY(9px)', offset: 0.35 }, { transform: 'translateY(0)' }],
  rocks: [0, -14, 11, -7, 4, 0].map((degrees) => ({ transform: `rotate(${degrees}deg)`, easing: 'linear' })),
  dozes: [{ opacity: 0 }, { opacity: 1, offset: 0.2 }, { opacity: 1, offset: 0.7, easing: 'part' }, { opacity: 0 }],
};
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
  // An open dialog, or a sky that is changing, leaves the press to the root.
  if (above[0] === document.documentElement) return false;
  return above.slice(0, above.findIndex((element) => element.contains(body)))
    .every((element) => !element.closest(CONTROL) && getComputedStyle(element).backgroundColor === 'rgba(0, 0, 0, 0)');
}

/** A surprise, never a control: listens without taking the press; true while the body answers. */
export function useWink(ref: RefObject<SVGSVGElement | null>): boolean {
  const [winking, setWinking] = useState(false);
  useEffect(() => {
    let down: PointerEvent | null = null;
    // Judged as it comes down: by the time it is released, the press may have closed the dialog over the sky.
    const onPointerDown = (event: PointerEvent) => {
      down = event.button === 0 && ref.current && !reducedMotion() && touches(ref.current, event) ? event : null;
    };
    const onPointerUp = ({ clientX, clientY }: PointerEvent) => {
      if (down && Math.hypot(clientX - down.clientX, clientY - down.clientY) <= STILL_PX) setWinking(true);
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
    const moves = parts.map((part) => play(part, 'wink', WINKS[part.dataset.wink!]!, { duration: 'fete' })?.finished);
    void Promise.allSettled(moves).then(() => setWinking(false));
  }, [winking, ref]);
  return winking;
}
