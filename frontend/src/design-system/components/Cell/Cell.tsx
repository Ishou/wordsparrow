import { css, cx } from 'styled-system/css';
import { AnswerArrows, type AnswerDirection } from './AnswerArrow';

const base = css({
  position: 'relative',
  aspectRatio: '1',
  display: 'flex',
  alignItems: 'center',
  justifyContent: 'center',
  // Centres the letter on the face, above the edge.
  paddingBottom: '2px',
  fontFamily: 'wsDisplay',
  fontWeight: 'semibold',
  fontSize: '1.95em',
  lineHeight: 1,
  borderRadius: '8px',
  userSelect: 'none',
});

const face = {
  plain: css({ bg: 'ws.cell', color: 'ws.text', '--edge': 'token(colors.ws.cellEdge)' }),
  word: css({ bg: 'ws.actionSoft', color: 'ws.text', '--edge': 'token(colors.ws.cellWordEdge)' }),
  active: css({ bg: 'ws.action', color: 'ws.onAction' }),
  solved: css({ bg: 'ws.cellSolved', color: 'ws.text', '--edge': 'token(colors.ws.cellSolvedEdge)' }),
  // ADR-0129 §7: a letter found in a shared game wears its finder's seat colour, the same in every ambience.
  seat: css({ bg: 'var(--player-color)', color: 'ws.onSeat', '--edge': 'rgba(33,75,64,0.28)' }),
};

const line = {
  edge: css({ boxShadow: 'inset 0 -2.5px 0 var(--edge)' }),
  // A found letter of the current word keeps its colour.
  ring: css({ boxShadow: 'inset 0 0 0 2px token(colors.ws.action)' }),
  // A seat colour is as light at night as by day, so its ring does not follow the ambience.
  seatRing: css({ boxShadow: 'inset 0 0 0 2px token(colors.ws.seatRing)' }),
};

const FACES = { empty: 'plain', filled: 'plain', solved: 'solved', activeWord: 'word', active: 'active' } as const;

// A found letter shows by its shape too, not by its colour alone.
const leaf = css({ position: 'absolute', top: '7%', right: '7%', width: '21%', height: '21%', transformOrigin: '10% 95%', pointerEvents: 'none' });
const leafOnPlain = css({ fill: 'ws.leaf' });
const leafOnSeat = css({ fill: 'ws.onSeat' });

export type CellState = keyof typeof FACES;

export interface CellProps {
  readonly state: CellState;
  readonly letter?: string;
  // ADR-0086: when solved, tint the fill from the ancestor's `--player-color`.
  readonly tinted?: boolean;
  // When solved/locked, mark this cell as part of the currently-selected word.
  readonly selected?: boolean;
  /** Answers that start in this cell. */
  readonly arrows?: readonly AnswerDirection[];
}

export function Cell({ state, letter, tinted, selected, arrows = [] }: CellProps) {
  const solved = state === 'solved';
  const showSelected = solved && selected === true;
  const onSeat = solved && tinted === true;
  return (
    <div
      data-cell-state={state}
      data-selected={showSelected ? 'true' : undefined}
      className={cx(
        base,
        face[onSeat ? 'seat' : FACES[state]],
        state !== 'active' && line[showSelected ? (onSeat ? 'seatRing' : 'ring') : 'edge'],
      )}
    >
      <AnswerArrows directions={arrows} on={onSeat ? 'seat' : state === 'active' ? 'active' : 'plain'} />
      {solved ? <svg viewBox="0 0 12 12" aria-hidden="true" data-leaf="" className={cx(leaf, onSeat ? leafOnSeat : leafOnPlain)}><path d="M1 11C1 4.5 4.5 1 11 1 11 7.5 7.5 11 1 11Z" /></svg> : null}
      {state !== 'empty' && letter ? <span>{letter}</span> : null}
    </div>
  );
}
