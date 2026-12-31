import { css } from 'styled-system/css';

/** The cells of the small grids drawn on a choice. */
export const cell = css({ fill: 'ws.cell' });
export const clue = css({ fill: 'ws.drawnClue' });

/** How many of the `places` of a small grid to fill for a `share` of 0 to 1: only an untouched grid is bare, only a finished one is full. */
export function filledPlaces(share: number, places: number): number {
  if (share <= 0) return 0;
  return share >= 1 ? places : Math.min(places - 1, Math.max(1, Math.round(share * places)));
}
