import { css } from 'styled-system/css';

/** The small grids drawn on a choice: their ground, their cells and their clues; the chosen one takes the accent. */
export const mat = css({ fill: 'ws.drawnMat', '[aria-pressed=true] &': { fill: 'ws.drawnMatChosen' } });
export const lines = css({ stroke: 'ws.drawnMat', '[aria-pressed=true] &': { stroke: 'ws.drawnMatChosen' } });
export const cell = css({ fill: 'ws.cell' });
export const clue = css({ fill: 'ws.clueSurface', '[aria-pressed=true] &': { fill: 'ws.cellAction' } });
