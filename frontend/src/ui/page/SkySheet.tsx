import { css } from 'styled-system/css';

const sheet = css({ position: 'absolute', insetInline: 0, top: 0, bottom: '-16px', zIndex: -1, opacity: 0, color: 'ws.skyTop', pointerEvents: 'none', transition: 'opacity 160ms', _motionReduce: { transition: 'none' }, '[data-scrolled=true] > &': { opacity: 1, _before: { pointerEvents: 'auto' } }, _before: { content: '""', position: 'absolute', inset: '0 0 11px', bg: 'currentColor' }, '& > svg': { position: 'absolute', bottom: 0, left: 0, width: '100%', height: '12px' } });
/** The edge of a sheet of paper laid across the page, 400 by 12. */
export const WAVE = 'M0 7C40 0 60 0 90 1S160 10 200 10S280 1 320 1S380 5 400 5';

/** Behind a bar that stays: a sheet of the same sky, under which the content goes; what it hides takes no press. */
export function SkySheet() {
  return <div className={sheet} aria-hidden="true"><svg viewBox="0 0 400 12" preserveAspectRatio="none"><path d={`${WAVE}V0H0z`} fill="currentColor" /></svg></div>;
}
