import { css } from 'styled-system/css';

/** The face of a letter cell: its colour, and the colour and width of the line that tells its state. */
export const cellFace = {
  plain: css({ '--face': 'token(colors.ws.cell)', '--edge': 'token(colors.ws.cellEdge)', '--rim': { base: '0px', _strongContrast: '2px' }, bg: 'var(--face)', color: 'ws.cellInk' }),
  word: css({ '--face': 'token(colors.ws.cellWord)', bg: 'var(--face)', color: 'ws.cellInk' }),
  // Lifted by its shadows alone: moved, the cell would leave its letter behind.
  active: css({ '--face': 'token(colors.ws.cellAction)', zIndex: 1, bg: 'var(--face)', color: 'ws.onCellAction', boxShadow: 'calc(var(--paper-side) * -1px) -2px 0 token(colors.ws.cellAction), calc(var(--paper-side) * 4px) 5px 0 token(colors.ws.cellShade)', _strongContrast: { boxShadow: 'inset 0 0 0 2px token(colors.ws.cellInk), inset 0 0 0 4px token(colors.ws.onCellAction), calc(var(--paper-side) * 4px) 5px 0 token(colors.ws.cellShade)' }, '@media (forced-colors: active)': { forcedColorAdjust: 'none', bg: 'Highlight', color: 'HighlightText' } }),
  solved: css({ '--face': 'token(colors.ws.cellSolved)', '--edge': 'token(colors.ws.cellSolvedEdge)', '--rim': { base: '2px', _strongContrast: '3px' }, bg: 'var(--face)', color: 'ws.cellInk' }),
  wrong: css({ '--face': 'token(colors.ws.cellWrong)', '--edge': 'token(colors.ws.cellEdge)', '--rim': { base: '0px', _strongContrast: '2px' }, bg: 'var(--face)', color: 'ws.cellInk' }),
  given: css({ '--face': 'token(colors.ws.cellGiven)', '--edge': 'token(colors.ws.cellGivenEdge)', '--rim': { base: '2px', _strongContrast: '3px' }, bg: 'var(--face)', color: 'ws.cellInk' }),
  seat: css({ '--face': 'var(--player-color)', '--edge': { base: 'color-mix(in srgb, var(--player-color) 34%, token(colors.ws.onSeat))', _strongContrast: 'token(colors.ws.onSeat)' }, '--rim': { base: '2px', _strongContrast: '3px' }, bg: 'var(--face)', color: 'ws.onSeat' }),
};

/** The line of a state, and what the cell casts in the gap around it. */
export const cellEdge = css({ boxShadow: 'inset 0 0 0 var(--rim) var(--edge), var(--cast, calc(var(--paper-side) * 2px) 2px 0 token(colors.ws.cellShade))' });
/** Around each letter of the word in hand, in place of its edge. */
export const cellRing = css({ boxShadow: 'inset 0 0 0 3px token(colors.ws.cellAction), var(--cast, calc(var(--paper-side) * 2px) 2px 0 token(colors.ws.cellShade))', _strongContrast: { boxShadow: 'inset 0 0 0 5px token(colors.ws.cellAction), var(--cast, calc(var(--paper-side) * 2px) 2px 0 token(colors.ws.cellShade))' } });
/** Laid over a cell for the time of a movement: it casts nothing of its own. */
export const castsNothing = css({ '--cast': '0 0 transparent' });

/** The letter written in a cell, by the face it lies on; one class each, since two `color` utilities on one element would race on stylesheet order. */
export const letterInk = {
  idle: css({ color: 'ws.cellInk' }),
  active: css({ color: 'ws.onCellAction', '@media (forced-colors: active)': { forcedColorAdjust: 'none', color: 'HighlightText' } }),
  seat: css({ color: 'ws.onSeat' }),
  given: css({ color: 'ws.cellInk' }),
  wrong: css({ color: 'ws.cellInk' }),
};

/** Centres a capital on the face, inside the edge: the font draws it a little low in its line. */
export const onCellFace = css({ paddingBottom: 'calc(token(spacing.cellEdge) + 0.065em)', paddingRight: 'cellEdge' });
