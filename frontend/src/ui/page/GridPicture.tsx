import { useId } from 'react';
import { css, cx } from 'styled-system/css';
import type { Puzzle } from '@/domain';
import { posKey } from '@/ui/components/grid/playLayout';
import { Defs } from '@/ui/home/HomeGreetingArt';

const CELL = 24;
const PITCH = 25;
const BIRD = 46;
// Room above the first row for the bird to stand on it.
const PERCH = 24;
const PETALS = ['#EFA3BA', '#F6C3D1'] as const;
const BLOOM_MS = 1180;

const picture = css({ display: 'block', width: '100%', maxHeight: 'var(--picture-max, none)', userSelect: 'none' });
const edge = css({ fill: 'ws.sable' });
const paper = css({ fill: 'ws.surface' });
const clue = css({ fill: 'ws.clueSurface' });
const ink = css({ fill: 'ws.text', fontFamily: 'wsDisplay', fontSize: '14px', fontWeight: 'medium', textAnchor: 'middle' });
const inkOnSeat = css({ fill: 'ws.onSeat', fontFamily: 'wsDisplay', fontSize: '14px', fontWeight: 'medium', textAnchor: 'middle' });
const opening = css({ transformBox: 'fill-box', transformOrigin: 'center', animation: 'wsFlowerOpen 420ms ease-out both', _motionReduce: { animation: 'none' } });

export interface GridPictureProps {
  readonly puzzle: Puzzle;
  readonly letters: ReadonlyArray<{ readonly row: number; readonly column: number; readonly letter: string }>;
  /** Seat of the player who found each letter, keyed as on the board; without it the definitions are in flower. */
  readonly seatAt?: ReadonlyMap<string, number>;
  /** The flowers open one after the other, once. */
  readonly opens?: boolean;
}

/** A finished grid seen from afar. Decoration: the words around it carry the facts. */
export function GridPicture({ puzzle, letters, seatAt, opens = false }: GridPictureProps) {
  const id = `${useId().replace(/:/g, '')}-`;
  const letterAt = new Map(letters.map((l) => [posKey(l.row, l.column), l.letter]));
  const width = puzzle.width * PITCH - 1;
  const height = puzzle.height * PITCH;
  const top = seatAt ? 0 : -PERCH;
  return (
    <svg className={picture} viewBox={`0 ${top} ${width} ${height - top}`} aria-hidden="true">
      {puzzle.cells.map((cell) => {
        const { row, col } = cell.position;
        const key = posKey(row, col);
        const [x, y] = [col * PITCH, row * PITCH];
        if (cell.kind === 'letter') {
          const seat = seatAt?.get(key);
          return (
            <g key={key} data-seat={seat}>
              <rect className={edge} x={x} y={y + 1.2} width={CELL} height={CELL} rx="3.5" />
              <rect className={seat === undefined ? paper : undefined} fill={seat === undefined ? undefined : `var(--colors-ws-seat${seat % 8})`} x={x} y={y} width={CELL} height={CELL} rx="3.5" />
              <text className={seat === undefined ? ink : inkOnSeat} x={x + CELL / 2} y={y + 17}>{letterAt.get(key)}</text>
            </g>
          );
        }
        return (
          <g key={key}>
            <rect className={clue} x={x} y={y} width={CELL} height={CELL} rx="3.5" />
            {cell.kind === 'definition' && !seatAt ? (
              <g transform={`translate(${x + CELL / 2} ${y + CELL / 2}) scale(0.58)`}>
                <g className={cx(opens && opening)} style={opens ? { animationDelay: `${Math.round(((row + col) / (puzzle.width + puzzle.height)) * BLOOM_MS)}ms` } : undefined} data-flower="">
                  {[0, 72, 144, 216, 288].map((a) => <circle key={a} cy="-9.4" r="9.6" fill={PETALS[(row * 2 + col) % 3 === 0 ? 1 : 0]} transform={`rotate(${a})`} />)}
                  <circle r="4.6" fill="#F2CF6E" />
                </g>
              </g>
            ) : null}
          </g>
        );
      })}
      {seatAt ? null : (
        <>
          <Defs p={id} />
          <use href={`#${id}bird`} width={BIRD} height={BIRD} transform={`translate(${width - 22} -33) scale(-1 1)`} />
        </>
      )}
    </svg>
  );
}
