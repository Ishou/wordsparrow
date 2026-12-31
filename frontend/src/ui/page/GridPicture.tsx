import { useId, type CSSProperties } from 'react';
import { css } from 'styled-system/css';
import type { DefinitionCell, Puzzle } from '@/domain';
import { posKey, stacked } from '@/ui/components/grid/playLayout';
import { Defs } from '@/ui/home/HomeGreetingArt';

const CELL = 24;
const PITCH = 25;
// At the foot and on the right of a letter cell, as on the board it takes the place of.
const FACE = CELL - 0.65;
const BIRD = 46;
// Room above the first row for the bird to stand on it.
const PERCH = 24;
const PETALS = ['#EFA3BA', '#F6C3D1'] as const;

const picture = css({ display: 'block', overflow: 'visible', transformOrigin: '0 0', width: '100%', maxHeight: 'var(--picture-max, none)', userSelect: 'none' });
const edge = css({ fill: 'ws.cellEdge' });
const paper = css({ fill: 'ws.cell' });
const ownPaper = css({ fill: 'ws.cellWord' });
const clue = css({ fill: 'ws.clueSurface' });
const authorClue = css({ fill: 'ws.authorClue' });
const ink = css({ fill: 'ws.cellInk', fontFamily: 'wsDisplay', fontSize: '14px', fontWeight: 'medium', textAnchor: 'middle' });
const inkOnSeat = css({ fill: 'ws.onSeat', fontFamily: 'wsDisplay', fontSize: '14px', fontWeight: 'medium', textAnchor: 'middle' });
const flower = css({ transformBox: 'fill-box', transformOrigin: 'center' });
// Seen only while it fades: the grid as it was played turns into its picture.
const green = css({ opacity: 0, fill: 'ws.cellSolved' });

export interface GridPictureProps {
  readonly puzzle: Puzzle;
  readonly letters: ReadonlyArray<{ readonly row: number; readonly column: number; readonly letter: string }>;
  /** Seat of the player who found each letter, keyed as on the board; without it the definitions are in flower. */
  readonly seatAt?: ReadonlyMap<string, number>;
  /** The author's own letters, on a grid nobody has played: no flower yet. */
  readonly own?: ReadonlySet<string>;
  /** Just finished: its cells start in the green they were played in (see useFinale). */
  readonly fresh?: boolean;
  /** The letters found on a grid left unfinished: a definition is in flower once all its words are. */
  readonly found?: ReadonlySet<string>;
  /** Finished with letters revealed: closed buds stand for the flowers (ADR-0135). */
  readonly inBud?: boolean;
}

// From a definition: where its word starts, then which way it goes.
const WORD_PATH = { right: [0, 1, 0, 1], down: [1, 0, 1, 0], 'right-down': [0, 1, 1, 0], 'down-right': [1, 0, 0, 1] } as const;

function allFound({ position, clues }: DefinitionCell, letters: ReadonlySet<string>, found: ReadonlySet<string>): boolean {
  return clues.every(({ arrow }) => {
    const [startRow, startCol, down, across] = WORD_PATH[arrow];
    for (let row = position.row + startRow, col = position.col + startCol; letters.has(posKey(row, col)); row += down, col += across) {
      if (!found.has(posKey(row, col))) return false;
    }
    return true;
  });
}

/** A finished grid seen from afar. Decoration: the words around it carry the facts. */
export function GridPicture({ puzzle, letters, seatAt, own, fresh = false, found, inBud = false }: GridPictureProps) {
  const id = `${useId().replace(/:/g, '')}-`;
  const letterAt = new Map(letters.map((l) => [posKey(l.row, l.column), l.letter]));
  const letterCells = new Set(puzzle.cells.filter((c) => c.kind === 'letter').map((c) => posKey(c.position.row, c.position.col)));
  const width = puzzle.width * PITCH - 1;
  const height = puzzle.height * PITCH;
  const top = seatAt ? 0 : -PERCH;
  return (
    <svg data-picture="" className={picture} viewBox={`0 ${top} ${width} ${height - top}`} aria-hidden="true">
      {puzzle.cells.map((cell) => {
        const { row, col } = cell.position;
        const key = posKey(row, col);
        const [x, y] = [col * PITCH, row * PITCH];
        if (cell.kind === 'letter') {
          const seat = seatAt?.get(key);
          return (
            <g key={key} data-seat={seat}>
              <rect className={edge} x={x} y={y} width={CELL} height={CELL} rx="3.5" />
              <rect className={seat !== undefined ? undefined : own?.has(key) ? ownPaper : paper} fill={seat === undefined ? undefined : `var(--colors-ws-seat${seat % 8})`} x={x} y={y} width={FACE} height={FACE} rx="3.5" />
              {fresh ? <rect data-green="" data-row={row} data-col={col} className={green} x={x} y={y} width={CELL} height={CELL} rx="3.5" /> : null}
              <text className={seat === undefined ? ink : inkOnSeat} x={x + CELL / 2} y={y + 17}>{letterAt.get(key)}</text>
            </g>
          );
        }
        const [first, second] = cell.kind === 'definition' ? stacked(cell.clues).map(({ byAuthor }) => (byAuthor ? 'author' : 'site')) : [];
        return (
          <g key={key}>
            <rect data-clue={first} className={first === 'author' ? authorClue : clue} x={x} y={y} width={CELL} height={CELL} rx="3.5" />
            {second && second !== first ? <path data-clue={second} className={second === 'author' ? authorClue : clue} d={`M${x} ${y + CELL / 2}h${CELL}v${CELL / 2 - 3.5}a3.5 3.5 0 0 1 -3.5 3.5h${7 - CELL}a3.5 3.5 0 0 1 -3.5 -3.5z`} /> : null}
            {cell.kind === 'definition' && inBud ? <use data-bud="" href={`#${id}bud`} x={x + 1} y={y + 2} width={CELL - 2} height={CELL - 2} /> : cell.kind === 'definition' && !seatAt && !own && (!found || allFound(cell, letterCells, found)) ? (
              <g transform={`translate(${x + CELL / 2} ${y + CELL / 2}) scale(0.58)`}>
                <g className={flower} data-flower="" data-row={row} data-col={col}>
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
          <g data-bird=""><use href={`#${id}bird`} width={BIRD} height={BIRD} transform={`translate(${width - 22} -33) scale(-1 1)`} style={{ '--paper-mirror': -1 } as CSSProperties} /></g>
        </>
      )}
    </svg>
  );
}
