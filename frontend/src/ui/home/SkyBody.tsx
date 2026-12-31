import { useRef } from 'react';
import { css, cx } from 'styled-system/css';
import { PaperSkyShapes } from '@/ui/paper-look/PaperSky';
import { useWink } from './useWink';

// Both are drawn and CSS shows one, so the prerendered page already has the right one.
export const nightOnly = css({ display: 'none', _dark: { display: 'block' } });
export const notAtNight = css({ _dark: { display: 'none' } });
const body = css({ overflow: 'visible' });

/** The square that tells the hour, sun or moon (ADR-0138); it answers a touch once. */
export function SkyBody({ className, high }: { readonly className: string; /** For a scene that can hold it higher or lower. */ readonly high?: boolean }) {
  const drawing = useRef<SVGSVGElement>(null);
  const winking = useWink(drawing);
  return (
    <svg ref={drawing} data-sky-body="" data-high={high ? '' : undefined} className={cx(body, className)} viewBox="-65 -65 130 130" aria-hidden="true">
      <PaperSkyShapes dozing={winking === 'nuit'} />
    </svg>
  );
}
