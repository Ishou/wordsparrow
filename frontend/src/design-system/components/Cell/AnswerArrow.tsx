import { css, cx } from 'styled-system/css';

/** Where an answer starts from its clue, and the way it then goes. */
export type AnswerDirection = 'right' | 'down' | 'right-down' | 'down-right';

const PATHS: Record<AnswerDirection, string> = {
  right: 'M0 7h7M4.2 3.8 7.4 7 4.2 10.2',
  down: 'M7 0v7M3.8 4.2 7 7.4 10.2 4.2',
  'right-down': 'M0 3h4.5a2.5 2.5 0 0 1 2.5 2.5V10M4 7.2 7 10.2 10 7.2',
  'down-right': 'M3 0v4.5A2.5 2.5 0 0 0 5.5 7H10M7.2 4 10.2 7 7.2 10',
};

const arrow = css({
  position: 'absolute',
  width: '25%',
  height: '25%',
  fill: 'none',
  strokeWidth: '2',
  strokeLinecap: 'round',
  strokeLinejoin: 'round',
  pointerEvents: 'none',
  zIndex: 1,
});
const place = {
  right: css({ left: 0, top: '36%' }),
  down: css({ top: 0, left: '37.5%' }),
  'right-down': css({ left: 0, top: '5%' }),
  'down-right': css({ top: 0, left: '5%' }),
};
// Two bent arrows would meet in the corner.
const besideOther = css({ top: 0, left: '37.5%' });

const ink = {
  plain: css({ stroke: 'ws.arrow', '@media (forced-colors: active)': { stroke: 'CanvasText' } }),
  seat: css({ stroke: 'ws.arrowOnSeat', '@media (forced-colors: active)': { stroke: 'CanvasText' } }),
  active: css({ stroke: 'ws.onCellAction', '@media (forced-colors: active)': { stroke: 'HighlightText' } }),
};

// Where a line passes, a margin of the face sets the arrow off; into the word in hand, it takes the ink of its clue.
const inkOnWord = css({ '&&': { stroke: 'ws.onClueCurrent', '@media (forced-colors: active)': { stroke: 'CanvasText' } } });
const halo = css({ stroke: 'var(--face)', strokeWidth: '5.2', '@media (forced-colors: active)': { stroke: 'Canvas' } });

export interface AnswerArrowsProps {
  readonly directions: readonly AnswerDirection[];
  readonly on: keyof typeof ink;
  /** The line that passes under them: around the word in hand, or inside a wrong letter. */
  readonly crossing?: 'word' | 'frame';
}

export function AnswerArrows({ directions, on, crossing }: AnswerArrowsProps) {
  const bothBent = directions.includes('right-down') && directions.includes('down-right');
  return directions.map((direction) => (
    <svg
      key={direction}
      viewBox="0 0 14 14"
      aria-hidden="true"
      data-arrow={direction}
      className={cx(arrow, ink[on], bothBent && direction === 'down-right' ? besideOther : place[direction], crossing === 'word' && inkOnWord)}
    >
      {crossing ? <path className={halo} d={PATHS[direction]} /> : null}
      <path d={PATHS[direction]} />
    </svg>
  ));
}
