import { useRef } from 'react';
import { castAt, SparrowShapes } from '@/design-system';
import { Moving } from './Moving';
import { useDrawingId } from './PaperSheet';
import type { Stream } from './streamMoves';
import { useAnswer } from './useAnswer';

const HULL = 'M-31-14L-12-7H12L31-14L19 8H-19z';
/** Folded from one sheet: the far side, the one in front, and the flap turned down over it. */
function Boat() {
  return (
    <>
      <path d={HULL} style={{ fill: 'var(--colors-ws-scene-shade)', ...castAt(0.5) }} />
      <path d="M-31-14L-10-10.5H10L31-14L12-4H-12z" fill="#E0A458" />
      {[['perched', 'calc(1 - var(--paper-night))', -17], ['sleeping', 'var(--paper-night)', -22.5]].map(([pose, opacity, y]) => (
        <g key={pose} style={{ opacity }} transform={`translate(0 ${y})`}><SparrowShapes perched tail="#143F30" pose={pose as 'perched'} /></g>
      ))}
      <path d={HULL} fill="#FFF6E0" />
      <path d="M-31-14L-12-7L-19 8zM31-14L12-7L19 8z" fill="#FFE2AE" />
      <path d="M-12-7H12L0 2z" fill="#FFCF7D" />
    </>
  );
}

const theBird = () => 'bird' as const;
const aWhile = () => 3;

/** The stream: the bird drifts by on it, in a paper boat come from under the bridge. */
export function PaperStream({ stream: { spot: box, out, moves } }: { readonly stream: Stream }) {
  const id = useDrawingId();
  const spot = useRef<SVGRectElement>(null);
  const [answer, shown] = useAnswer(spot, theBird, moves, aWhile);
  const calm = answer?.calm ?? false;
  return (
    <>
      <rect ref={spot} data-spot="stream" {...box} fill="none" />
      {answer ? (
        <g ref={shown} clipPath={`url(#${id}out)`}>
          <clipPath id={`${id}out`}><path d={out} /></clipPath>
          <clipPath id={`${id}dry`}><path d="M-60-60H60V0Q0 5-60 0z" /></clipPath>
          <Moving name="boat" moves={moves} calm={calm}>
            <ellipse cy="1" rx="33" ry="5.4" fill="none" stroke="#FFF" strokeWidth="1.8" opacity="0.85" />
            <g clipPath={`url(#${id}dry)`}><Moving name="rock" moves={moves} calm={calm}><Boat /></Moving></g>
          </Moving>
        </g>
      ) : null}
    </>
  );
}
