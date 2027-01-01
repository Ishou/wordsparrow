import type { CSSProperties, ReactNode } from 'react';
import { castAt, litEdge } from '@/design-system';
import { CARD_GARDEN } from './cardGarden';
import { GARDENS, type GardenPaint, type GardenPiece } from './gardenShapes';
import { PaperPattern } from './PaperPattern';
import { useDrawingId } from './PaperSheet';

const scene = (name: string) => `var(--colors-ws-scene-${name})`;
const darker = (colour: string, by: number) => `color-mix(in srgb, ${colour}, #0A2A28 ${by}%)`;
const whiter = (colour: string, by: number) => `color-mix(in srgb, ${colour}, #FFF ${by}%)`;
const ROSE = '#D93F6C';

const PAINTS: Readonly<Record<GardenPaint, string>> = {
  hillFar: scene('hill-far'), hillMid: scene('hill-mid'), hillNear: `color-mix(in srgb, ${scene('hill')}, ${scene('hill-mid')} 25%)`, mist: scene('mist'),
  bank: scene('bank'), water: scene('water'), shore: darker(scene('hill'), 35), shoreEnd: darker(scene('hill'), 35), footing: darker(scene('stone'), 15), hill: scene('hill'), sand: scene('sand'),
  trunk: scene('bark'), pine: scene('pine'), needles: scene('pine-edge'),
  plinth: whiter(scene('bark'), 12), wall: scene('wall'), lattice: `color-mix(in srgb, ${scene('bark')}, ${scene('wall')} 45%)`, post: scene('bark'), eave: `color-mix(in srgb, ${scene('bark')} 35%, transparent)`,
  roof: scene('roof'), tiles: whiter(scene('roof'), 24), ridge: whiter(scene('roof'), 14), knob: ROSE,
  rail: darker(ROSE, 25), bridge: ROSE, bridgeEdge: litEdge(ROSE), stoneSide: darker(scene('stone'), 35), stone: scene('stone'),
  ground: 'var(--colors-ws-ground)',
};

function Piece({ paint, d, prefix, width, cast, pattern, rim, lit, cut }: GardenPiece & { readonly paint: GardenPaint; readonly d: string; readonly prefix: string }) {
  const colour = PAINTS[paint];
  const line = rim ? { fill: 'none', stroke: litEdge(colour), strokeWidth: 1.1, strokeOpacity: 0.75 } : undefined;
  return (
    <>
      {cast ? <path d={d} style={{ fill: scene('shade'), ...castAt(cast) }} /> : null}
      {width ? <path d={d} fill="none" strokeWidth={width} style={{ stroke: colour }} /> : (
        <path d={d} style={{ fill: colour, opacity: paint === 'mist' ? 'calc(1 - var(--paper-night))' : undefined, ...(cut && { stroke: darker(scene('bank'), 32), strokeWidth: cut, paintOrder: 'stroke' }), ...(lit && { stroke: litEdge(colour), strokeWidth: 0.6 }) }} />
      )}
      {pattern ? <path d={d} fill={`url(#${prefix}${pattern})`} /> : null}
      {rim ? <path d={rim === true ? d : rim} style={line} /> : null}
    </>
  );
}

const IRIS = ['M0-24C-9-22-11-30-6-33L0-29L6-33C11-30 9-22 0-24z', 'M0-28C-4-33-3-38 0-41C3-38 4-33 0-28z', 'M0-24L-3-17L0-19.5L3-17z'] as const;

function Irises({ transform }: { readonly transform: string }) {
  const leaf = { fill: `color-mix(in srgb, #8CC66B, #BFE3C4 calc(var(--paper-night) * 100%))` };
  return (
    <g transform={transform}>
      <path d="M1 5C2-10 9-21 23-25C13-18 8-8 7 5zM-3 5C-4-12-9-24-21-31C-15-20-10-8-9 5z" style={{ fill: 'color-mix(in srgb, #66AC5A, #96CDA6 calc(var(--paper-night) * 100%))' }} />
      <path d="M-3 5C-4-8-5-20-2-32M5 5C5-4 7-12 12-19" fill="none" strokeWidth="2.2" strokeLinecap="round" style={{ stroke: leaf.fill }} />
      <path d="M-7 5C-9-5-16-12-27-13C-19-8-14-2-13 5zM8 5C9-3 15-9 26-9C19-5 15 0 14 5zM-1 5C-1-9 3-20 8-27C6-16 5-6 4 5z" style={leaf} />
      {([['#FFF1EC', '#FFF6EB', '#DDB1BB', 'translate(-2 -32) rotate(-4) scale(1.05) translate(0 24)'], ['#F28BA4', '#F8BDC4', '#D46A87', 'translate(12 -19) rotate(12) scale(.72) translate(0 24)']] as const).map(([petals, light, shade, place]) => (
        <g key={place} transform={place}>{[petals, light, shade].map((fill, i) => <path key={fill} d={IRIS[i]} fill={fill} />)}</g>
      ))}
    </g>
  );
}

export interface GardenProps {
  readonly view: keyof typeof GARDENS | 'card';
  readonly className?: string;
  readonly style?: CSSProperties;
  /** What lives in it, between the irises and the near ground. */
  readonly children?: ReactNode;
}

/** The garden under the sky, down to the crest of the ground the page goes on with; still, so that it is painted once. */
export function Garden({ view, className, style, children }: GardenProps) {
  const prefix = useDrawingId();
  const { viewBox, hemp, waves, irises, pieces, ground } = view === 'card' ? CARD_GARDEN : GARDENS[view];
  return (
    <svg className={className} style={style} viewBox={viewBox} overflow="visible" aria-hidden="true">
      <defs>
        <PaperPattern id={`${prefix}hemp`} name="hemp" size={hemp} />
        <PaperPattern id={`${prefix}waves`} name="waves" size={waves} />
      </defs>
      {pieces.map(([paint, d, how]) => <Piece key={d} paint={paint} d={d} prefix={prefix} {...how} />)}
      {irises ? <Irises transform={irises} /> : null}
      {children}
      {ground ? <Piece paint="ground" d={ground} prefix={prefix} cast={0.6} rim /> : null}
    </svg>
  );
}
