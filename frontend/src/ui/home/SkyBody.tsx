import { css } from 'styled-system/css';
import { litPath, moonPhase } from './HomeGreetingArt';

// All four skies are drawn and CSS shows one, so the prerendered page already has the right one.
const matin = css({ display: 'none', _matin: { display: 'block' } });
const apresMidi = css({ _matin: { display: 'none' }, _soir: { display: 'none' }, _dark: { display: 'none' } });
const soir = css({ display: 'none', _soir: { display: 'block' } });
export const nightOnly = css({ display: 'none', _dark: { display: 'block' } });

const RAYS = Array.from({ length: 8 }, (_, i) => i * 45);
const NIGHT_MOON = 27;

/** The sun, or tonight's moon, drawn around the middle of a square. */
export function SkyBody({ now, className }: { readonly now: Date; readonly className: string }) {
  return (
    <svg data-sky-body className={className} aria-hidden="true" viewBox="-65 -65 130 130">
      <g className={matin}>
        <circle r="50" fill="#F7C877" opacity="0.18" />
        <circle r="37" fill="#F7C877" opacity="0.34" />
        <circle r="26" fill="#F8CE86" />
      </g>
      <g className={apresMidi}>
        <g stroke="#F0B65A" strokeWidth="4" strokeLinecap="round" opacity="0.7">
          {RAYS.map((a) => <line key={a} x1="35" x2="45" transform={`rotate(${a})`} />)}
        </g>
        <circle r="28" fill="#F4B048" />
      </g>
      <g className={soir}>
        <circle r="58" fill="#F6C98C" opacity="0.22" />
        <circle r="38" fill="#F6C98C" opacity="0.95" />
      </g>
      <g className={nightOnly}>
        <circle r="42" fill="#F2ECD6" opacity="0.07" />
        <path d={litPath(NIGHT_MOON, moonPhase(now))} fill="#F2ECD6" />
      </g>
    </svg>
  );
}
