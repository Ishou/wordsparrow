import { useEffect, useState, type SVGProps } from 'react';
import { css } from 'styled-system/css';
import type { SparrowPose } from '@/design-system';
import { reducedMotion } from '@/ui/lib/motion';
import { BirdShapes } from '@/ui/page/Bird';

// Both are drawn and CSS shows one, so the prerendered page already has the right one.
const awake = css({ _dark: { display: 'none' } });
const asleep = css({ display: 'none', _dark: { display: 'block' } });
// On its own layer: ending a hop must not start the flight again.
const hopping = css({ transformBox: 'fill-box', transformOrigin: 'center', animation: 'wsBirdHops token(durations.eclosion) token(easings.arrive)' });

// Touched in its sleep: one eye opens, looks aside, and closes.
const STIRS = [['peeking', 700], ['glancing', 700]] as const;

type HomeBirdProps = Pick<SVGProps<SVGSVGElement>, 'className' | 'style' | 'viewBox'> & {
  /** By day; at night it sleeps. */
  readonly pose?: SparrowPose;
  readonly mirrored?: boolean;
};

/** The bird of the home. A touch makes it hop by day and open one eye at night: a surprise, never a control. */
export function HomeBird({ pose, mirrored, viewBox = '-30 -24 60 48', ...place }: HomeBirdProps) {
  const [hops, setHops] = useState(false);
  const [stir, setStir] = useState<number | null>(null);
  useEffect(() => {
    if (stir === null) return;
    // Without motion the eye stays where it looks, for as long.
    const next = setTimeout(() => setStir(stir + 1 < STIRS.length ? stir + 1 : null), STIRS[stir]![1]);
    return () => clearTimeout(next);
  }, [stir]);
  const touched = () => {
    if (document.documentElement.dataset.theme !== 'dark') setHops(true);
    else setStir((now) => now ?? 0);
  };
  const nightPose = stir === null ? 'sleeping' : reducedMotion() ? 'peeking' : STIRS[stir]![0];
  return (
    <svg data-bird="" viewBox={viewBox} onPointerUp={touched} onAnimationEnd={() => setHops(false)} {...place}>
      <g className={hops ? hopping : undefined}>
        <g className={awake}><BirdShapes pose={pose} mirrored={mirrored} /></g>
        <g className={asleep} data-pose={nightPose}><BirdShapes pose={nightPose} mirrored={mirrored} /></g>
      </g>
    </svg>
  );
}
