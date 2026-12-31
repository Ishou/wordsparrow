import { css, cx } from 'styled-system/css';
import { AnswerArrows, type AnswerDirection } from './AnswerArrow';
import { Cross, Diamond, Leaf } from './CellMarks';
import { cellEdge, cellFace, cellRing, onCellFace } from './cellLook';

const base = css({
  position: 'relative',
  aspectRatio: '1',
  display: 'flex',
  alignItems: 'center',
  justifyContent: 'center',
  fontFamily: 'wsDisplay',
  fontWeight: 'semibold',
  fontSize: '1.95em',
  lineHeight: 1,
  borderRadius: 'wsCell',
  userSelect: 'none',
});

// With the colours of the player's device, no shade and no shadow is left: each state takes a line, and the cursor a fill.
const deviceEdge = css({ '@media (forced-colors: active)': { outline: '1px solid CanvasText', outlineOffset: '-1px' } });
const deviceRing = css({ '@media (forced-colors: active)': { outline: '4px solid Highlight', outlineOffset: '-4px' } });
const deviceCursor = css({ '@media (forced-colors: active)': { outline: '8px double Highlight', outlineOffset: '-8px' } });
// A seat colour is as light at night as by day, so its ring does not follow the ambience; under the cursor a found letter is as solid as a definition.
const lines = {
  seatRing: css({ boxShadow: 'inset 0 0 0 3px token(colors.ws.seatRing), calc(var(--paper-side) * 2px) 2px 0 token(colors.ws.cellShade)', _strongContrast: { boxShadow: 'inset 0 0 0 5px token(colors.ws.seatRing), calc(var(--paper-side) * 2px) 2px 0 token(colors.ws.cellShade)' } }),
  cursor: css({ zIndex: 1, boxShadow: 'inset 0 0 0 5.5px token(colors.ws.cellAction), calc(var(--paper-side) * -1px) -2px 0 token(colors.ws.cellAction), calc(var(--paper-side) * 4px) 5px 0 token(colors.ws.cellShade)', _strongContrast: { boxShadow: 'inset 0 0 0 8px token(colors.ws.cellAction), calc(var(--paper-side) * 4px) 5px 0 token(colors.ws.cellShade)' } }),
  seatCursor: css({ zIndex: 1, boxShadow: 'inset 0 0 0 5.5px token(colors.ws.seatRing), calc(var(--paper-side) * -1px) -2px 0 token(colors.ws.seatRing), calc(var(--paper-side) * 4px) 5px 0 token(colors.ws.cellShade)', _strongContrast: { boxShadow: 'inset 0 0 0 8px token(colors.ws.seatRing), calc(var(--paper-side) * 4px) 5px 0 token(colors.ws.cellShade)' } }),
};
const line = {
  edge: cx(cellEdge, deviceEdge),
  // The current word; a found letter keeps its colour.
  ring: cx(cellRing, deviceRing),
  seatRing: cx(lines.seatRing, deviceRing),
  cursor: cx(lines.cursor, deviceCursor),
  seatCursor: cx(lines.seatCursor, deviceCursor),
};

const FACES = { empty: 'plain', filled: 'plain', solved: 'solved', given: 'given', activeWord: 'word', active: 'active', wrong: 'wrong' } as const;

export type CellState = keyof typeof FACES;

export interface CellProps {
  readonly state: CellState;
  readonly letter?: string;
  // ADR-0086: when solved, tint the fill from the ancestor's `--player-color`.
  readonly tinted?: boolean;
  // When solved or given, mark this cell as part of the currently-selected word.
  readonly selected?: boolean;
  /** The cursor is on this found or given letter; `state` says it for the others. */
  readonly inHand?: boolean;
  /** The letter is known to be wrong; shows in any state. */
  readonly wrong?: boolean;
  /** Answers that start in this cell. */
  readonly arrows?: readonly AnswerDirection[];
}

export function Cell({ state, letter, tinted, selected, inHand = false, wrong = false, arrows = [] }: CellProps) {
  const solved = state === 'solved';
  // Both keep their own colour under the word in hand and under the cursor.
  const keepsFace = solved || state === 'given';
  const showSelected = keepsFace && selected === true;
  const showInHand = keepsFace && inHand;
  const onSeat = solved && tinted === true;
  const inWord = showSelected || state === 'activeWord';
  // A wrong letter keeps its face under the line of the word.
  const face = onSeat ? 'seat' : wrong && state === 'activeWord' ? 'wrong' : FACES[state];
  return (
    <div
      data-cell-state={state}
      data-selected={showSelected ? 'true' : undefined}
      data-in-hand={showInHand ? 'true' : undefined}
      className={cx(
        base,
        onCellFace,
        cellFace[face],
        state !== 'active' && line[showInHand ? (onSeat ? 'seatCursor' : 'cursor') : showSelected ? (onSeat ? 'seatRing' : 'ring') : inWord ? 'ring' : 'edge'],
      )}
    >
      <AnswerArrows directions={arrows} on={onSeat ? 'seat' : state === 'active' ? 'active' : 'plain'} crossing={inWord ? 'word' : wrong && state !== 'active' ? 'frame' : undefined} />
      {solved ? <Leaf onSeat={onSeat} /> : null}
      {state === 'given' ? <Diamond /> : null}
      {wrong ? <Cross active={state === 'active'} /> : null}
      {state !== 'empty' && letter ? <span>{letter}</span> : null}
    </div>
  );
}
