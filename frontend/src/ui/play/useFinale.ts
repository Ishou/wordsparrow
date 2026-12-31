import { useEffect, useLayoutEffect, useRef, type RefObject } from 'react';
import type { Vibration } from '@/application/session/Vibration';
import type { Position } from '@/domain';
import { ms, play, type Frame } from '@/ui/lib/motion';

const FADE_IN: Frame[] = [{ opacity: 0 }, { opacity: 1 }];
const FADE_OUT: Frame[] = [{ opacity: 1 }, { opacity: 0 }];
const RISE: Frame[] = [{ opacity: 0, transform: 'translateY(12px)' }, { opacity: 1, transform: 'none' }];
const GROW: Frame[] = [{ transform: 'scale(0.6, 0)' }, { transform: 'scale(0.98, 1.04)', offset: 0.75 }, { transform: 'none' }];
const BLOOM: Frame[] = [{ transform: 'scale(0) rotate(-40deg)' }, { transform: 'scale(1.12) rotate(4deg)', offset: 0.7 }, { transform: 'none' }];
const LAND: Frame[] = [{ opacity: 0, transform: 'translate(90px, -150px) rotate(18deg)' }, { opacity: 1, offset: 0.2 }, { transform: 'translate(26px, -30px) rotate(6deg)', offset: 0.7 }, { opacity: 1, transform: 'none' }];
const RINGS = 8;

/** Where a finished grid stood, and the cell that finished it. */
export interface Finish {
  readonly from: Position;
  readonly place: DOMRect | undefined;
}

/** Where the part of a grid that its picture shows stood, by its first column and row, and how many it and the grid have. */
export function placeOfPart(board: DOMRect, [col, row, shown, columns]: readonly number[]): DOMRect {
  const cell = board.width / columns!;
  return new DOMRect(board.left + col! * cell, board.top + row! * cell, shown! * cell, 0);
}

/** What puts the board of the picture, still flat, on the place of the one played; undefined when either has no size. */
export function overBoard(floor: { readonly left: number; readonly top: number; readonly width: number }, cells: number, board: DOMRect): string | undefined {
  if (!(floor.width > 0) || !(board.width > 0)) return undefined;
  // The picture shows a margin around its cells, the board played has none.
  const zoom = board.width / (floor.width * cells);
  const margin = ((1 - cells) / 2) * floor.width * zoom;
  return `translate(${board.left + board.width / 2 - floor.left - floor.width / 2}px, ${board.top - margin - floor.top}px) scale(${zoom})`;
}

/** The place of the floor before it is tilted. */
function flatPlace({ style }: HTMLElement, stage: Element) {
  const { left, top, width, height } = stage.getBoundingClientRect();
  const part = (side: 'left' | 'top' | 'width') => parseFloat(style[side]) / 100;
  return { left: left + part('left') * width, top: top + part('top') * height, width: part('width') * width };
}

/** Plays once, over what the grid was, when it has just been finished; any press or key shows the end at once. */
export function useFinale(screen: RefObject<HTMLElement | null>, finish: Finish | undefined, vibration: Vibration | undefined) {
  const finishRef = useRef(finish);
  const running = useRef<Animation[]>([]);
  const skipped = useRef(false);

  useLayoutEffect(() => {
    const [root, end] = [screen.current, finishRef.current];
    if (!root || !end) return;
    const all: Array<Animation | null> = [];
    const start = (...args: Parameters<typeof play>) => all.push(play(...args));
    const stage = root.querySelector('[data-picture]');
    const floor = stage?.querySelector<HTMLElement>('[data-floor]');
    if (stage && floor) {
      const { cells, part, perspective, tilt } = floor.dataset;
      const flat = (end.place && overBoard(flatPlace(floor, stage), Number(cells), placeOfPart(end.place, part!.split(' ').map(Number)))) ?? 'translate(0px, 0px) scale(1)';
      // The board tilts away from the player, then the garden stands up from its fold.
      start(floor, 'finale', [{ transform: `${flat} ${perspective} rotateX(0deg)` }, { transform: `translate(0px, 0px) scale(1) ${perspective} ${tilt}` }], { duration: 'eclosion' });
      start(stage.querySelector('[data-back]'), 'finale', [{ transform: `${perspective} rotateX(-90deg)` }, { transform: `${perspective} rotateX(0deg)` }], { duration: 'eclosion', delayMs: ms('passage') });
      start(stage.querySelector('[data-settles]'), 'finale', FADE_IN, { duration: 'passage', delayMs: ms('eclosion') });
      start(stage.querySelector('[data-tree]'), 'finale', GROW, { duration: 'eclosion', delayMs: ms('eclosion') });
    }
    start(root, 'finale', FADE_IN, { duration: 'passage' });

    const distance = (el: Element) => Math.hypot(Number(el.getAttribute('data-row')) - end.from.row, Number(el.getAttribute('data-col')) - end.from.col);
    const cells = [...root.querySelectorAll('[data-flower]:not([data-tree]), [data-green]')];
    const farthest = Math.max(1, ...cells.map(distance));
    const step = (ms('fete') - ms('eclosion')) / (RINGS + 1);
    for (const el of cells) {
      const delayMs = Math.floor((distance(el) / farthest) * (RINGS - 0.01)) * step;
      if (el.hasAttribute('data-flower')) start(el, 'finale', BLOOM, { duration: 'eclosion', delayMs });
      else start(el, 'finale', FADE_OUT, { duration: 'passage', easing: 'linear', delayMs });
    }

    const title = root.querySelector('h1');
    // The result is read at once: only the picture takes its time.
    start(title, 'finale', RISE, { duration: 'passage' });
    start(title?.nextElementSibling, 'finale', FADE_IN, { duration: 'passage', delayMs: ms('geste') });
    start(root.querySelector('[data-after]'), 'finale', FADE_IN, { duration: 'passage', delayMs: ms('passage') });
    start(root.querySelector('[data-bird]'), 'finale', LAND, { duration: 'eclosion', delayMs: ms('fete') - ms('eclosion') });
    running.current = all.filter((a) => a !== null);
    return () => running.current.splice(0).forEach((a) => a.cancel());
  }, [screen]);

  // After the board, whose own answer to the last letter it takes the place of.
  useEffect(() => {
    if (finishRef.current) vibration?.buzz('grid');
  }, [vibration]);

  const skip = (): boolean => {
    const left = running.current.filter((a) => a.playState !== 'finished');
    running.current = [];
    left.forEach((a) => a.finish());
    return left.length > 0;
  };
  return {
    onPointerDownCapture: () => { skipped.current = skip(); },
    // Only these two keys press a button: another one leaves the next press alone.
    onKeyDownCapture: ({ key }: { key: string }) => { skipped.current = skip() && (key === 'Enter' || key === ' '); },
    // The press that shows the end must not also press a button that was not there yet.
    onClickCapture: (e: { preventDefault: () => void; stopPropagation: () => void }) => {
      if (!skipped.current) return;
      skipped.current = false;
      e.preventDefault();
      e.stopPropagation();
    },
  };
}
