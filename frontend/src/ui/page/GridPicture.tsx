import { css } from 'styled-system/css';
import { castAt, SHADOWS } from '@/design-system';
import type { Puzzle } from '@/domain';
import { posKey } from '@/ui/components/grid/playLayout';
import { PaperBlossom, PaperFlowerDefs } from '@/ui/paper-look/PaperFlowers';
import { useDrawingId } from '@/ui/paper-look/PaperSheet';
import { BirdShapes } from './Bird';
import { ClueFace } from './ClueFace';

const CELL = 24;
const PITCH = 25;
// At the foot and on the right of a letter cell, as on the board it takes the place of.
const FACE = CELL - 0.65;
const RADIUS = 2.5;
// The board past its cells.
const EDGE = 4;
// Room above the first row for the bird to stand on it.
const PERCH = 24;

const FLOWERS = 4;

/** The few definitions in flower, spread over the grid. */
function inFlower({ cells }: Puzzle) {
  const clues = cells.flatMap(({ kind, position }) => (kind === 'definition' ? [position] : []));
  const step = Math.max(1, clues.length / FLOWERS);
  return clues.filter((_, i) => Math.floor((i + step / 2) / step) !== Math.floor((i - 1 + step / 2) / step)).slice(0, FLOWERS);
}

const picture = css({ display: 'block', overflow: 'visible', transformOrigin: '0 0', width: '100%', maxHeight: 'var(--picture-max, none)', userSelect: 'none' });
const edge = css({ fill: 'ws.cellEdge' });
const paper = css({ fill: 'ws.cell' });
const ownPaper = css({ fill: 'ws.cellWord' });
const ink = css({ fill: 'ws.cellInk', fontFamily: 'wsDisplay', fontSize: '14px', fontWeight: 'medium', textAnchor: 'middle' });
const inkOnSeat = css({ fill: 'ws.onSeat', fontFamily: 'wsDisplay', fontSize: '14px', fontWeight: 'medium', textAnchor: 'middle' });

export interface GridPictureProps {
  readonly puzzle: Puzzle;
  readonly letters: ReadonlyArray<{ readonly row: number; readonly column: number; readonly letter: string }>;
  /** Seat of the player who found each letter, keyed as on the board; without it a few definitions are in flower. */
  readonly seatAt?: ReadonlyMap<string, number>;
  /** The author's own letters, on a grid nobody has played: no flower yet. */
  readonly own?: ReadonlySet<string>;
}

/** A grid seen from afar, flat; one the player has finished opens in `PopUpGrid`. Decoration: the words around it carry the facts. */
export function GridPicture({ puzzle, letters, seatAt, own }: GridPictureProps) {
  const id = useDrawingId();
  const letterAt = new Map(letters.map((l) => [posKey(l.row, l.column), l.letter]));
  const width = puzzle.width * PITCH - 1;
  const height = puzzle.height * PITCH;
  const top = seatAt ? 0 : -PERCH;
  const flowers = seatAt || own ? [] : inFlower(puzzle);
  const sheet = <rect x={-EDGE} y={-EDGE} width={width + 2 * EDGE} height={height + 2 * EDGE - 1} rx="5" />;
  return (
    <svg data-picture="" className={picture} viewBox={`0 ${top} ${width} ${height - top}`} aria-hidden="true">
      <PaperFlowerDefs prefix={id} />
      <g style={{ ...SHADOWS, ...castAt(0.9) }}>{sheet}</g>
      <g style={{ fill: 'var(--colors-ws-pop-board)' }}>{sheet}</g>
      {puzzle.cells.map((cell) => {
        const { row, col } = cell.position;
        const key = posKey(row, col);
        const [x, y] = [col * PITCH, row * PITCH];
        if (cell.kind !== 'letter') return <ClueFace key={key} clues={cell.kind === 'definition' ? cell.clues : undefined} x={x} y={y} size={CELL} radius={RADIUS} />;
        const seat = seatAt?.get(key);
        return (
          <g key={key} data-seat={seat}>
            <rect className={edge} x={x} y={y} width={CELL} height={CELL} rx={RADIUS} />
            <rect className={seat !== undefined ? undefined : own?.has(key) ? ownPaper : paper} fill={seat === undefined ? undefined : `var(--colors-ws-seat${seat % 8})`} x={x} y={y} width={FACE} height={FACE} rx={RADIUS} />
            <text className={seat === undefined ? ink : inkOnSeat} x={x + CELL / 2} y={y + 17}>{letterAt.get(key)}</text>
          </g>
        );
      })}
      {flowers.map(({ row, col }, i) => <PaperBlossom key={posKey(row, col)} prefix={id} x={col * PITCH + CELL / 2} y={row * PITCH + CELL / 2} r={9.5} angle={i * 23} tone={i % 2 ? 'petal' : 'rose'} />)}
      {seatAt ? null : <g data-bird="" transform={`translate(${width - 24} ${-EDGE - 13})`}><g transform="scale(0.82)"><BirdShapes mirrored /></g></g>}
    </svg>
  );
}
