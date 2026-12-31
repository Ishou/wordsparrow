import { useRef } from 'react';
import { css } from 'styled-system/css';
import { litPath, moonPhase } from './HomeGreetingArt';
import { useWink } from './useWink';

// All four skies are drawn and CSS shows one, so the prerendered page already has the right one.
const matin = css({ display: 'none', _matin: { display: 'block' } });
const apresMidi = css({ _matin: { display: 'none' }, _soir: { display: 'none' }, _dark: { display: 'none' } });
const soir = css({ display: 'none', _soir: { display: 'block' } });
export const nightOnly = css({ display: 'none', _dark: { display: 'block' } });

const RAYS = Array.from({ length: 8 }, (_, i) => i * 45);
const NIGHT_MOON = 27;

/** The sun, or tonight's moon, drawn around the middle of a square; it answers a touch once. */
export function SkyBody({ now, className }: { readonly now: Date; readonly className: string }) {
  const body = useRef<SVGSVGElement>(null);
  const winking = useWink(body);
  return (
    <svg ref={body} data-sky-body className={className} aria-hidden="true" viewBox="-65 -65 130 130">
      <g className={matin}>
        <circle data-wink="swells" r="50" fill="var(--colors-ws-sun-low-halo)" opacity="0.18" />
        <circle r="37" fill="var(--colors-ws-sun-low-halo)" opacity="0.34" />
        <circle data-wink="swells" r="26" fill="var(--colors-ws-sun-low)" />
      </g>
      <g className={apresMidi}>
        <g data-wink="turns" stroke="var(--colors-ws-sun-rays)" strokeWidth="4" strokeLinecap="round" opacity="0.7">
          {RAYS.map((a) => <line key={a} x1="35" x2="45" transform={`rotate(${a})`} />)}
        </g>
        <circle data-wink="swells" r="28" fill="var(--colors-ws-sun-high)" />
      </g>
      <g className={soir}>
        <circle r="58" fill="var(--colors-ws-sun-setting)" opacity="0.22" />
        <circle data-wink="bows" r="38" fill="var(--colors-ws-sun-setting)" opacity="0.95" />
      </g>
      <g className={nightOnly}>
        <circle r="42" fill="var(--colors-ws-moon)" opacity="0.07" />
        <g data-wink="rocks">
          <path d={litPath(NIGHT_MOON, moonPhase(now))} fill="var(--colors-ws-moon)" />
          {winking ? (
            // On a full disc: a crescent has no room for a face.
            <g data-wink="dozes" opacity="0">
              <circle r={NIGHT_MOON} fill="var(--colors-ws-moon)" />
              <path d="M-15 0 q4.5 5 9 0 M6 0 q4.5 5 9 0 M-4 10 q4 3.5 8 0" fill="none" stroke="var(--colors-ws-moon-face)" strokeWidth="2.2" strokeLinecap="round" />
            </g>
          ) : null}
        </g>
      </g>
    </svg>
  );
}
