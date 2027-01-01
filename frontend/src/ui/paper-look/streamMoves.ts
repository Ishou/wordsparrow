import type { Frame } from '@/ui/lib/motion';
import { at, round, type Box, type Move, type Moves } from './sceneMoves';

export interface Stream {
  readonly spot: Box;
  /** What the bridge does not hide: under its arch, and all that lies on this side of it. */
  readonly out: string;
  readonly moves: Moves;
}

/** A place of the boat: where the water meets its middle, and its size there. */
type Place = readonly [x: number, y: number, size: number];

/** Goes through these places at one pace, slower where it is small; stays at `seen` in the calm picture. */
function sails(places: ReadonlyArray<Place>, seen: number, leaves: boolean): Move {
  const pose = ([x, y, size]: Place) => at(x, y, ` scale(${size})`);
  const steps = places.map((place, i) => {
    const [x, y] = places[i - 1] ?? place;
    return Math.hypot(place[0] - x, place[1] - y) / place[2];
  });
  const all = steps.reduce((sum, step) => sum + step);
  let gone = 0;
  return {
    calm: { transform: pose(places[seen]!), opacity: 1 },
    frames: places.map((place, i): Frame => {
      gone += steps[i]!;
      return { transform: pose(place), opacity: leaves && i === places.length - 1 ? 0 : 1, offset: Math.min(1, gone / all), easing: 'linear' };
    }),
  };
}

/** Three slow swells, as even as a sine. */
const SWELL = 24;
const rock: Move = {
  calm: { transform: 'rotate(0deg)' },
  frames: Array.from({ length: SWELL + 1 }, (_, i): Frame => ({ transform: `rotate(${round(2.5 * Math.sin((i / SWELL) * 6 * Math.PI))}deg)`, offset: i / SWELL, easing: 'linear' })),
};

export const STREAMS: Readonly<Record<'phone' | 'wide', Stream>> = {
  phone: {
    spot: { x: 126, y: 318, width: 190, height: 36 }, out: 'M100 360V325L112.5 324Q144 290.5 175.5 324V250H440V360z',
    moves: { rock, boat: sails([[148, 306, 0.22], [146, 321, 0.29], [147, 328, 0.35], [150, 336, 0.41], [163, 342, 0.46], [186, 344.5, 0.52], [222, 344, 0.54], [262, 341, 0.54], [310, 337.5, 0.54], [360, 335.5, 0.54], [412, 334.5, 0.54]], 6, false) },
  },
  wide: {
    spot: { x: 600, y: 398, width: 420, height: 44 }, out: 'M560 460V408L580 406Q626 356 672 406V300H1100V460z',
    moves: { rock, boat: sails([[628, 378, 0.34], [628, 399, 0.45], [631, 411, 0.56], [640, 422, 0.68], [660, 431, 0.8], [698, 435, 0.88], [750, 433.5, 0.88], [810, 429.5, 0.88], [880, 426.5, 0.88], [950, 425.5, 0.88], [1010, 425, 0.88]], 6, true) },
  },
};
