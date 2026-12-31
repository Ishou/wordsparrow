import { css } from 'styled-system/css';

/** One choice shown by a picture (`data-frame`), over a radio button that takes the press. */
export const option = css({
  position: 'relative',
  cursor: 'pointer',
  fontWeight: 'black',
  '& input': { position: 'absolute', inset: 0, width: '100%', height: '100%', margin: 0, opacity: 0, cursor: 'pointer' },
  '& [data-frame]': { position: 'relative', borderRadius: 'wsPicture', transition: 'box-shadow {durations.geste} {easings.arrive}' },
  '& [data-mark]': { display: 'none' },
  '@media (hover: hover) and (pointer: fine)': { '&:hover input:not(:checked) ~ [data-frame]': { boxShadow: '0 0 0 2.5px color-mix(in srgb, token(colors.ws.action) 45%, transparent)' } },
  '& input:checked ~ [data-frame]': { boxShadow: '0 0 0 2.5px token(colors.ws.action)' },
  '& input:checked ~ [data-frame] [data-mark]': { display: 'flex' },
  '& input:focus-visible ~ [data-frame]': { outline: '3px solid token(colors.ws.focus)', outlineOffset: '4px' },
});
/** The tick on the picture chosen (`data-mark`). */
export const mark = css({ position: 'absolute', right: '-8px', top: '-9px', width: '24px', height: '24px', borderRadius: '8px', bg: 'ws.action', color: 'ws.onAction', alignItems: 'center', justifyContent: 'center', boxShadow: '0 0 0 2px token(colors.ws.surface)' });
