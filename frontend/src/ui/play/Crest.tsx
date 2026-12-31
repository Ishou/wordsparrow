import { css, cx } from 'styled-system/css';

const crest = css({ position: 'absolute', left: '50%', width: '100vw', transform: 'translateX(-50%)', pointerEvents: 'none', '@media (min-width: 1024px) and (pointer: fine)': { display: 'none' }, _lying: { display: 'none' }, _lyingTablet: { display: 'none' } });
const top = css({ top: '-8px', height: '9px' });
const foot = css({ top: '-5px', height: '6px' });
const far = css({ fill: 'ws.sceneHillFar' });
const board = css({ fill: 'ws.board' });
const ground = css({ fill: 'ws.groundMid' });

/** The cut edge of the sheets of a phone: the hill the grid lies on, or the ground before it. */
export function Crest({ of }: { readonly of: 'board' | 'ground' }) {
  return of === 'board' ? (
    <svg className={cx(crest, top)} viewBox="0 0 400 9" preserveAspectRatio="none" aria-hidden="true">
      <path className={far} d="M0 3C40 0 60 0 90 1S150 6 200 5 280 0 320 1 380 4 400 3V9H0Z" />
      <path className={board} d="M0 7C50 4 90 4 130 5S220 8 260 7 340 3 370 4 390 6 400 6V9H0Z" />
    </svg>
  ) : (
    <svg className={cx(crest, foot)} viewBox="0 0 400 6" preserveAspectRatio="none" aria-hidden="true"><path className={ground} d="M0 4C50 1 90 1 140 2.5S240 5 290 3.5 360 1 400 3V6H0Z" /></svg>
  );
}
