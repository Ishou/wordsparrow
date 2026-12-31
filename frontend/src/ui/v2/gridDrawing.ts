import { css } from 'styled-system/css';

/** The cells of the small grids drawn on a choice; the clues of the chosen one take the accent. */
export const cell = css({ fill: 'ws.cell' });
export const clue = css({ fill: 'ws.drawnClue', '[aria-pressed=true] &': { fill: 'ws.action', _dark: { fill: 'ws.action' } } });
