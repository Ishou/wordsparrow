import { litEdge } from '@/design-system';

const MIST = 'var(--colors-ws-scene-mist)';
const SKY = 'var(--colors-ws-sky-top)';
// From the sheet behind to the one in front.
const SHEETS = [`color-mix(in srgb, ${MIST} 45%, ${SKY})`, `color-mix(in srgb, ${MIST} 72%, ${SKY})`, `color-mix(in srgb, ${MIST}, #FFF 30%)`];

/** One strip of a cloud: where it begins, its width, and its height. */
export type Strip = readonly [x: number, y: number, width: number, height: number];

/** A cloud of rounded strips of paper, the farthest first. */
export function PaperCloud({ strips }: { readonly strips: ReadonlyArray<Strip> }) {
  const from = SHEETS.length - strips.length;
  return strips.map(([x, y, width, height], i) => {
    const fill = SHEETS[from + i]!;
    return <rect key={`${x} ${y}`} x={x} y={y} width={width} height={height} rx={height / 2} strokeWidth="0.8" style={{ fill, stroke: litEdge(fill) }} />;
  });
}

/** A square star, a little askew, `size` from side to side. */
export type Star = readonly [x: number, y: number, size: number, turn: number];

export function PaperStars({ stars }: { readonly stars: ReadonlyArray<Star> }) {
  return stars.map(([x, y, size, turn]) => (
    <rect key={`${x} ${y}`} x={-size / 2} y={-size / 2} width={size} height={size} rx={size * 0.2} transform={`translate(${x} ${y}) rotate(${turn})`} opacity={size > 4 ? 0.95 : 0.7} style={{ fill: 'var(--colors-ws-scene-sun)' }} />
  ));
}
