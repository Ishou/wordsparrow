import { useEffect, useRef, type RefObject } from 'react';

// A finger that moved further was selecting, scrolling or moving a grid.
const STILL_PX = 10;
// Too close to a button, a finger was aiming at the button.
const NEAR_PX = 10;
const CONTROL = 'a, button, input, select, textarea, label, summary, [role]:not([role=presentation])';

/** Whether nothing but scenery lies over a drawing at this point: it stands behind the page, which receives every press. */
export function inTheOpen(drawing: Element, x: number, y: number, kept = CONTROL): boolean {
  if (drawing.checkVisibility?.({ opacityProperty: true }) === false) return false;
  const above = document.elementsFromPoint(x, y);
  const under = above.findIndex((element) => element.contains(drawing));
  // Nothing is found where the drawing has scrolled out of the window; an open dialog, or a sky that is changing, leaves the press to the root.
  if (under < 0 || above[0] === document.documentElement) return false;
  return above.slice(0, under)
    .every((element) => !element.closest(kept) && getComputedStyle(element).backgroundColor === 'rgba(0, 0, 0, 0)');
}

/** Whether a press lands within a spot of the scenery, away from every control and from the bird, which answers for itself. */
export function onSpot(spot: Element, { clientX: x, clientY: y }: PointerEvent): boolean {
  const { left, top, width, height } = spot.getBoundingClientRect();
  if (x < left || x > left + width || y < top || y > top + height) return false;
  return [[0, 0], [-NEAR_PX, 0], [NEAR_PX, 0], [0, -NEAR_PX], [0, NEAR_PX]].every(([dx, dy]) => {
    const [px, py] = [x + dx!, y + dy!];
    return (px < 0 || py < 0 || px >= innerWidth || py >= innerHeight) ? dx !== 0 || dy !== 0 : inTheOpen(spot, px, py, `${CONTROL}, [data-bird]`);
  });
}

/** A surprise, never a control: listens without taking the press. */
export function useTouched<T extends Element>(ref: RefObject<T | null>, hits: (drawing: T, event: PointerEvent) => boolean, onTouched: () => void): void {
  const answer = useRef(onTouched);
  useEffect(() => { answer.current = onTouched; });
  useEffect(() => {
    let down: PointerEvent | null = null;
    // Judged as it comes down: by the time it is released, the press may have closed the dialog over the sky.
    const onPointerDown = (event: PointerEvent) => {
      down = event.button === 0 && ref.current && hits(ref.current, event) ? event : null;
    };
    const onPointerUp = ({ clientX, clientY }: PointerEvent) => {
      if (down && Math.hypot(clientX - down.clientX, clientY - down.clientY) <= STILL_PX) answer.current();
      down = null;
    };
    document.addEventListener('pointerdown', onPointerDown, { capture: true, passive: true });
    document.addEventListener('pointerup', onPointerUp, { passive: true });
    return () => {
      document.removeEventListener('pointerdown', onPointerDown, { capture: true });
      document.removeEventListener('pointerup', onPointerUp);
    };
  }, [ref, hits]);
}
