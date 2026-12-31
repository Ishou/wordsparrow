import { css, cx } from 'styled-system/css';
import { AnswerArrows, type AnswerDirection } from './AnswerArrow';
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
const line = {
  edge: cx(cellEdge, css({ '@media (forced-colors: active)': { outline: '1px solid CanvasText', outlineOffset: '-1px' } })),
  // The current word; a found letter keeps its colour.
  ring: cx(cellRing, css({ '@media (forced-colors: active)': { outline: '4px solid Highlight', outlineOffset: '-4px' } })),
  // A seat colour is as light at night as by day, so its ring does not follow the ambience.
  seatRing: css({ boxShadow: 'inset 0 0 0 2px token(colors.ws.seatRing)', _strongContrast: { boxShadow: 'inset 0 0 0 4px token(colors.ws.seatRing)' }, '@media (forced-colors: active)': { outline: '4px solid Highlight', outlineOffset: '-4px' } }),
  // The cursor on a found letter, as solid as on a definition.
  cursor: css({ boxShadow: 'inset 0 0 0 4px token(colors.ws.cellAction)', _strongContrast: { boxShadow: 'inset 0 0 0 7px token(colors.ws.cellAction)' }, '@media (forced-colors: active)': { outline: '8px double Highlight', outlineOffset: '-8px' } }),
  seatCursor: css({ boxShadow: 'inset 0 0 0 4px token(colors.ws.seatRing)', _strongContrast: { boxShadow: 'inset 0 0 0 7px token(colors.ws.seatRing)' }, '@media (forced-colors: active)': { outline: '8px double Highlight', outlineOffset: '-8px' } }),
};

const FACES = { empty: 'plain', filled: 'plain', solved: 'solved', given: 'given', activeWord: 'word', active: 'active', wrong: 'wrong' } as const;

// A found letter shows by its shape too, not by its colour alone.
const mark = css({ position: 'absolute', top: '7%', right: '7%', width: '21%', height: '21%', pointerEvents: 'none' });
const leaf = css({ transformOrigin: '10% 95%' });
const leafOnPlain = css({ fill: 'ws.leaf', '@media (forced-colors: active)': { fill: 'CanvasText' } });
const leafOnSeat = css({ fill: 'ws.onSeat', '@media (forced-colors: active)': { fill: 'CanvasText' } });
const dot = css({ fill: 'ws.onMarkerSoft', '@media (forced-colors: active)': { fill: 'CanvasText' } });
const cross = css({ fill: 'none', strokeWidth: '2.6', strokeLinecap: 'round' });
const crossOnPlain = css({ stroke: 'ws.cellWrongInk', '@media (forced-colors: active)': { stroke: 'CanvasText' } });
const crossOnActive = css({ stroke: 'ws.onCellAction', '@media (forced-colors: active)': { stroke: 'HighlightText' } });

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
  return (
    <div
      data-cell-state={state}
      data-selected={showSelected ? 'true' : undefined}
      data-in-hand={showInHand ? 'true' : undefined}
      className={cx(
        base,
        onCellFace,
        cellFace[onSeat ? 'seat' : FACES[state]],
        state !== 'active' && line[showInHand ? (onSeat ? 'seatCursor' : 'cursor') : showSelected ? (onSeat ? 'seatRing' : 'ring') : state === 'activeWord' ? 'ring' : 'edge'],
      )}
    >
      <AnswerArrows directions={arrows} on={onSeat ? 'seat' : state === 'active' ? 'active' : 'plain'} />
      {solved ? <svg viewBox="0 0 12 12" aria-hidden="true" data-leaf="" className={cx(mark, leaf, onSeat ? leafOnSeat : leafOnPlain)}><path d="M1 11C1 4.5 4.5 1 11 1 11 7.5 7.5 11 1 11Z" /></svg> : null}
      {state === 'given' ? <svg viewBox="0 0 12 12" aria-hidden="true" data-given="" className={cx(mark, dot)}><circle cx="7" cy="5" r="4" /></svg> : null}
      {wrong ? <svg viewBox="0 0 12 12" aria-hidden="true" data-cross="" className={cx(mark, cross, state === 'active' ? crossOnActive : crossOnPlain)}><path d="M2 2 10 10M10 2 2 10" /></svg> : null}
      {state !== 'empty' && letter ? <span>{letter}</span> : null}
    </div>
  );
}
