import { css } from 'styled-system/css';

/** The face of a letter cell: its colours, and the one of its edge. */
export const cellFace = {
  plain: css({ bg: 'ws.cell', color: 'ws.text', '--edge': 'token(colors.ws.cellEdge)' }),
  word: css({ bg: 'ws.actionSoft', color: 'ws.text' }),
  active: css({ bg: 'ws.action', color: 'ws.onAction', '@media (forced-colors: active)': { forcedColorAdjust: 'none', bg: 'Highlight', color: 'HighlightText' } }),
  solved: css({ bg: 'ws.cellSolved', color: 'ws.text', '--edge': 'token(colors.ws.cellSolvedEdge)' }),
  wrong: css({ bg: 'ws.cellWrong', color: 'ws.cellWrongInk', '--edge': 'token(colors.ws.cellWrongEdge)' }),
  // ADR-0135: a letter of the solution, which the player did not find.
  given: css({ bg: 'ws.markerSoft', color: 'ws.onMarkerSoft', '--edge': { base: 'token(colors.ws.marker)', _strongContrast: 'token(colors.ws.onMarkerSoft)' } }),
  // ADR-0129 §7: a letter found in a shared game wears its finder's seat colour, the same in every ambience.
  seat: css({ bg: 'var(--player-color)', color: 'ws.onSeat', '--edge': { base: 'rgba(33,75,64,0.28)', _strongContrast: 'token(colors.ws.onSeat)' } }),
};

export const cellEdge = css({ boxShadow: 'inset calc(-1 * token(spacing.cellEdge)) calc(-1 * token(spacing.cellEdge)) 0 var(--edge)', _strongContrast: { boxShadow: 'inset 0 0 0 1.5px var(--edge)' } });

/** Around each letter of the word in hand, in place of its edge. */
export const cellRing = css({ boxShadow: 'inset 0 0 0 2px token(colors.ws.action)', _strongContrast: { boxShadow: 'inset 0 0 0 4px token(colors.ws.action)' } });

/** Centres a capital on the face, inside the edge: the font draws it a little low in its line. */
export const onCellFace = css({ paddingBottom: 'calc(token(spacing.cellEdge) + 0.065em)', paddingRight: 'cellEdge' });
