import { css } from 'styled-system/css';

/** The cells of the small grids drawn on a choice; the clues of the chosen one take the accent. */
export const cell = css({ fill: 'white', _dark: { fill: 'ws.text' } });
export const clue = css({ fill: '#4F6E5C', _dark: { fill: '#5E8FA0' }, '[aria-pressed=true] &': { fill: 'ws.action', _dark: { fill: 'ws.action' } } });
