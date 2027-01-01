import type { SparrowPose } from '@/design-system';
import type { Frame } from '@/ui/lib/motion';
import { at, type Box, type Move, type Moves } from './sceneMoves';

interface Resident { readonly name: string; /** Where its feet rest once it is out. */ readonly x: number; readonly y: number; readonly scale: number; readonly pose: SparrowPose; readonly mirrored?: boolean }
export interface House extends Box {
  readonly spot: Box;
  readonly bars: number;
  readonly birds: ReadonlyArray<Resident>;
  /** The light that falls on the ground in front. */
  readonly glow: string;
  readonly moves: Moves;
}

/** Slides aside, waits, and comes back. */
function screen(by: number): Move {
  const [shut, open] = [at(0, 0), at(by, 0)];
  return { calm: { transform: open }, frames: [{ transform: shut }, { transform: open, offset: 0.14, easing: 'linear' }, { transform: open, offset: 0.84, easing: 'part' }, { transform: shut }] };
}

/** Comes from the middle of the doorway, hops in its place, and goes back in before the screens close. */
function resident([x, y]: readonly [number, number], high: number, from: number, hops: ReadonlyArray<number>): Move {
  const [away, here] = [{ transform: at(x, y, ' scale(0.5)'), opacity: 0 }, { transform: at(0, 0), opacity: 1 }];
  return {
    calm: here,
    frames: [
      away, { ...away, offset: from, easing: 'rebond' }, { ...here, offset: from + 0.1, easing: 'linear' },
      ...hops.flatMap((when): Frame[] => [{ ...here, offset: when, easing: 'arrive' }, { transform: at(0, -high), opacity: 1, offset: when + 0.04, easing: 'part' }, { ...here, offset: when + 0.08, easing: 'linear' }]),
      { ...here, offset: 0.78, easing: 'part' }, { ...away, offset: 0.86 }, away,
    ],
  };
}

function home(box: Box, more: Pick<House, 'spot' | 'bars' | 'birds' | 'glow'> & { readonly slide: number }): House {
  const [middle, sill] = [box.x + box.width / 2, box.y + box.height];
  const comes = (name: Resident['name'], from: number, hops: ReadonlyArray<number>) => {
    const { x, y, scale } = more.birds.find((bird) => bird.name === name)!;
    return resident([middle - x, sill - y], 14 * scale, from, hops);
  };
  return {
    ...box, ...more,
    moves: {
      left: screen(-more.slide), right: screen(more.slide),
      parent: comes('parent', 0.1, [0.64]), elder: comes('elder', 0.2, [0.36, 0.52]), younger: comes('younger', 0.27, [0.44, 0.58]),
      glow: { calm: { opacity: 0.38 }, frames: [{ opacity: 0 }, { opacity: 0.38, offset: 0.16, easing: 'linear' }, { opacity: 0.38, offset: 0.82, easing: 'part' }, { opacity: 0 }] },
    },
  };
}

export const HOUSES: Readonly<Record<'phone' | 'wide', House>> = {
  phone: home({ x: 214, y: 277.4, width: 26, height: 11 }, {
    spot: { x: 190, y: 250, width: 74, height: 46 }, bars: 1, slide: 13,
    birds: [{ name: 'parent', x: 227, y: 291, scale: 0.5, pose: 'perched', mirrored: true }, { name: 'elder', x: 208, y: 302, scale: 0.4, pose: 'puffed', mirrored: true }, { name: 'younger', x: 244, y: 301, scale: 0.34, pose: 'puffed' }],
    glow: 'M215 291H239L254 308H200z',
  }),
  wide: home({ x: 789.6, y: 304, width: 64.8, height: 20.6 }, {
    spot: { x: 750, y: 264, width: 146, height: 70 }, bars: 2, slide: 21.6,
    birds: [{ name: 'parent', x: 822, y: 328, scale: 0.9, pose: 'perched', mirrored: true }, { name: 'elder', x: 786, y: 345, scale: 0.66, pose: 'puffed', mirrored: true }, { name: 'younger', x: 856, y: 344, scale: 0.56, pose: 'puffed' }],
    glow: 'M801 330H843L872 358H772z',
  }),
};
