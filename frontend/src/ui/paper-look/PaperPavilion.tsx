import { useRef } from 'react';
import { SparrowShapes } from '@/design-system';
import { Moving } from './Moving';
import type { House } from './pavilionMoves';
import { useAnswer } from './useAnswer';

const scene = (name: string) => `var(--colors-ws-scene-${name})`;
const atHome = () => 'family' as const;
const aVisit = () => 2;

/** The sparrows' house: its paper screens slide open on the family, and close again. */
export function PaperPavilion({ house }: { readonly house: House }) {
  const spot = useRef<SVGRectElement>(null);
  const [answer, shown] = useAnswer(spot, atHome, house.moves, aVisit);
  const { x, y, width, height, bars, birds, glow } = house;
  const calm = answer?.calm ?? false;
  const screen = (left: number) => (
    <>
      <path d={`M${left} ${y}h${width / 2}v${height}h-${width / 2}z`} style={{ fill: scene('wall'), stroke: scene('bark'), strokeWidth: bars }} />
      <path d={`M${left + width / 4} ${y}v${height}M${left} ${y + height * 0.36}h${width / 2}M${left} ${y + height * 0.7}h${width / 2}`} fill="none" strokeWidth={bars * 0.45} style={{ stroke: `color-mix(in srgb, ${scene('bark')}, ${scene('wall')} 45%)` }} />
    </>
  );
  return (
    <>
      <rect ref={spot} data-spot="house" {...house.spot} fill="none" />
      {answer ? (
        <g ref={shown}>
          <path d={`M${x} ${y}h${width}v${height}h-${width}z`} style={{ fill: `color-mix(in srgb, #5B2A48, #FFF3C4 calc(var(--paper-night) * 100%))` }} />
          <g style={{ opacity: 'var(--paper-night)' }}><Moving name="glow" moves={house.moves} calm={calm}><path d={glow} fill="#FFE9A6" /></Moving></g>
          <Moving name="left" moves={house.moves} calm={calm}>{screen(x)}</Moving>
          <Moving name="right" moves={house.moves} calm={calm}>{screen(x + width / 2)}</Moving>
          {birds.map(({ name, x: feet, y: ground, scale, pose, mirrored }) => (
            <g key={name} transform={`translate(${feet} ${ground})`}>
              <Moving name={name} moves={house.moves} calm={calm}><g transform={`scale(${scale}) translate(0 -16)`}><SparrowShapes perched tail="#143F30" pose={pose} mirrored={mirrored} /></g></Moving>
            </g>
          ))}
        </g>
      ) : null}
    </>
  );
}
