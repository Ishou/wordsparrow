import { useMemo, type CSSProperties } from 'react';
import { css } from 'styled-system/css';
import { castAt, Cell, DefCell, SHADOWS, type AnswerDirection } from '@/design-system';
import type { Position, Puzzle } from '@/domain';
import { posKey, stacked } from '@/ui/components/grid/playLayout';
import { seatColorVars } from '@/ui/lib/playerColor';
import { Garden } from '@/ui/paper-look/Garden';
import { PaperBlossom, PaperBud, PaperFlowerDefs } from '@/ui/paper-look/PaperFlowers';
import { useDrawingId } from '@/ui/paper-look/PaperSheet';
import { PaperSkyShapes } from '@/ui/paper-look/PaperSky';
import { PaperTree, TREE_PERCH } from '@/ui/paper-look/PaperTree';
import { BirdShapes } from './Bird';
import { CELL, cellCentre, MARGIN, partOf, popUpLayout, startOf, TILT } from './popUp';

// The gap between two cells and the letters are in the same proportion as on the board played.
const GAP = CELL * (2 / 58);
const LETTERS = CELL * (16 / 58);
const FRAME = 3;
const BIRD = 1.28;

// As wide as its place, or as tall as the screen leaves it.
const stage = css({ position: 'relative', marginInline: 'auto', containerType: 'inline-size', userSelect: 'none' });
const layer = css({ position: 'absolute', overflow: 'visible' });
const floorLook = css({ position: 'absolute', display: 'grid', alignContent: 'start' });
const place = css({ position: 'relative', minWidth: 0 });
// Seen only while it fades: the grid as it was played turns into its picture.
const green = css({ position: 'absolute', inset: 0, opacity: 0 });
const byDay = css({ _dark: { display: 'none' } });
const byNight = css({ display: 'none', _dark: { display: 'inline' } });
// The sun or the moon, at the height of its hour.
const hour = css({ transform: 'translate(84px, 46px) scale(0.5)', _matin: { transform: 'translate(58px, 114px) scale(0.65)' }, _soir: { transform: 'translate(40px, 104px) scale(0.77)' }, _dark: { transform: 'translate(66px, 60px) scale(0.73)' } });
const haloOnCard = { '--colors-ws-scene-halo': 'color-mix(in srgb, var(--colors-ws-pop-sky), #FFF calc(24% - var(--paper-night) * 12%))' } as CSSProperties;

type Point = { readonly x: number; readonly y: number };
const at = ({ x, y }: Point, down = 0) => `${x.toFixed(1)} ${(y + down).toFixed(1)}`;
const percent = (part: number, whole: number) => `${((part / whole) * 100).toFixed(3)}%`;

/** Glad of a grid in flower: it sings by day and sleeps at night. */
function CardBird({ glad }: { readonly glad: boolean }) {
  if (!glad) return <BirdShapes mirrored />;
  return <><g className={byDay}><BirdShapes pose="singing" mirrored /></g><g className={byNight}><BirdShapes pose="sleeping" mirrored /></g></>;
}

export interface PopUpGridProps {
  readonly puzzle: Puzzle;
  readonly letters: ReadonlyArray<{ readonly row: number; readonly column: number; readonly letter: string }>;
  /** Seat of the player who found each letter, keyed as on the board: every letter takes the colour of its finder. */
  readonly seatAt?: ReadonlyMap<string, number>;
  /** Just finished: its cells start in the green they were played in (see useFinale). */
  readonly fresh?: boolean;
  /** Given up: its board is empty, for it tells no word. */
  readonly unfinished?: boolean;
  /** Finished with letters revealed: closed buds stand for the flowers (ADR-0135). */
  readonly inBud?: boolean;
}

/** A finished grid, opened like a card: a part of its board lies on the floor, the garden stands behind. Decoration: the words around it carry the facts. */
export function PopUpGrid({ puzzle, letters, seatAt, fresh = false, unfinished = false, inBud = false }: PopUpGridProps) {
  const id = useDrawingId();
  const part = useMemo(() => partOf(puzzle, seatAt), [puzzle, seatAt]);
  const { board, eye, width, fold, height, seen } = popUpLayout(part.columns, part.rows);
  const cellAt = new Map(puzzle.cells.map((cell) => [posKey(cell.position.row, cell.position.col), cell]));
  const letterAt = new Map(letters.map((l) => [posKey(l.row, l.column), l.letter]));
  const arrowsAt = new Map<string, AnswerDirection[]>();
  for (const cell of puzzle.cells) {
    if (cell.kind !== 'definition') continue;
    for (const { arrow } of cell.clues) {
      const start = startOf(cell.position, arrow);
      arrowsAt.set(posKey(start.row, start.col), [...(arrowsAt.get(posKey(start.row, start.col)) ?? []), arrow]);
    }
  }
  const left = (width - board.width) / 2;
  const floor = `M${at(seen(0, 0))}L${at(seen(board.width, 0))}L${at(seen(board.width, board.height), 4)}L${at(seen(0, board.height), 4)}z`;
  const treeSize = board.width * 0.0035;
  const treeInBud = inBud || unfinished;
  const perspective = `perspective(${((eye / width) * 100).toFixed(2)}cqw)`;
  const tilt = `rotateX(${TILT}deg)`;
  const whole = { inset: 0, width: '100%', height: '100%' };
  const wide = (units: number) => `${((units / width) * 100).toFixed(3)}cqw`;
  const isShown = ({ row, col }: Position) => row >= part.row && row < part.row + part.rows && col >= part.col && col < part.col + part.columns;
  const spots = Array.from({ length: part.rows * part.columns }, (_, i) => ({ row: part.row + Math.floor(i / part.columns), col: part.col + (i % part.columns) }));
  return (
    <div data-picture="" className={stage} style={{ aspectRatio: `${width.toFixed(1)} / ${height.toFixed(1)}`, width: `min(100%, calc(var(--picture-max, 100dvh) * ${(width / height).toFixed(4)}))` }} aria-hidden="true">
      <svg data-settles="" className={layer} style={whole} viewBox={`0 0 ${width} ${height}`}>
        <path d={floor} style={{ ...SHADOWS, ...castAt(2.6) }} />
        <path d={floor} style={{ fill: 'var(--colors-ws-pop-lip)' }} />
      </svg>
      <svg data-back="" className={layer} style={{ left: percent(left, width), top: 0, width: percent(board.width, width), height: percent(fold, height), transformOrigin: '50% 100%' }} viewBox={`0 0 ${board.width} ${fold}`}>
        <rect width={board.width} height={fold} rx="4" style={{ ...SHADOWS, ...castAt(1.7) }} />
        <rect width={board.width} height={fold} rx="4" fill="#FFF" />
        <svg x={FRAME} y={FRAME} width={board.width - 2 * FRAME} height={fold - FRAME} viewBox="0 0 264 186" preserveAspectRatio="xMidYMax slice">
          <rect x="-20" y="-20" width="304" height="230" style={{ fill: 'var(--colors-ws-pop-sky)' }} />
          <g className={hour} style={haloOnCard}><PaperSkyShapes /></g>
          <Garden view="card" />
        </svg>
      </svg>
      <div
        data-floor=""
        data-perspective={perspective}
        data-tilt={tilt}
        data-cells={((board.width - 2 * MARGIN) / board.width).toFixed(5)}
        data-part={`${part.col} ${part.row} ${part.columns} ${puzzle.width}`}
        className={floorLook}
        style={{ left: percent(left, width), top: percent(fold, height), width: percent(board.width, width), height: percent(board.height, height), padding: wide(MARGIN + GAP / 2), gap: wide(GAP), gridTemplateColumns: `repeat(${part.columns}, minmax(0, 1fr))`, gridAutoRows: wide(CELL - GAP), fontSize: wide(LETTERS), background: 'var(--colors-ws-pop-board)', borderTop: `${wide(1)} solid var(--colors-ws-pop-slot)`, transformOrigin: '50% 0', transform: `${perspective} ${tilt}` }}
      >
        {spots.map(({ row, col }) => {
          const key = posKey(row, col);
          const cell = cellAt.get(key);
          if (cell?.kind === 'definition') {
            const all = stacked(cell.clues);
            // A clue whose arrow is out of view leaves its room to the other one.
            const pointing = all.filter(({ arrow }) => isShown(startOf(cell.position, arrow)));
            const clues = pointing.length > 0 ? pointing : all;
            return <DefCell key={key} inPicture clues={clues.map(({ text }) => text)} authorClues={clues.map(({ byAuthor }) => byAuthor ?? false)} />;
          }
          if (cell?.kind !== 'letter') return <span key={key} />;
          const written = !unfinished && part.written.has(key);
          const seat = written ? seatAt?.get(key) : undefined;
          const letter = written ? letterAt.get(key) : undefined;
          return (
            <div key={key} data-cell="" data-seat={seat} className={place} style={seat === undefined ? undefined : seatColorVars(seat)}>
              <Cell state={seat !== undefined ? 'solved' : letter === undefined ? 'empty' : !seatAt && part.chosen.has(key) ? 'activeWord' : 'filled'} tinted letter={letter} arrows={arrowsAt.get(key)} />
              {fresh ? <div data-green="" data-row={row} data-col={col} className={green}><Cell state="solved" letter={letterAt.get(key)} arrows={arrowsAt.get(key)} /></div> : null}
            </div>
          );
        })}
      </div>
      <svg className={layer} style={whole} viewBox={`0 0 ${width} ${height}`}>
        <PaperFlowerDefs prefix={id} />
        <g transform={`translate(${at(seen(board.width * 0.78, 0))}) scale(${treeSize.toFixed(3)})`}>
          <g data-tree="" {...(treeInBud ? {} : { 'data-flower': '' })}><PaperTree prefix={id} inBud={treeInBud} /></g>
          <g data-bird=""><g transform={`translate(${TREE_PERCH.x} ${TREE_PERCH.y - 16 * BIRD}) scale(${BIRD})`}><CardBird glad={!treeInBud} /></g></g>
        </g>
        {(unfinished ? [] : part.flowers).map(({ row, col }, i) => {
          const { x, y, zoom } = seen(cellCentre(col - part.col), cellCentre(row - part.row));
          if (inBud) return <g key={posKey(row, col)} data-bud=""><PaperBud prefix={id} x={x} y={y + 3 * zoom} r={10 * zoom} angle={i * 17 - 16} /></g>;
          return (
            <g key={posKey(row, col)} transform={`translate(${at({ x, y })})`}>
              <g data-flower="" data-row={row} data-col={col}><PaperBlossom prefix={id} x={0} y={0} r={10.5 * zoom} angle={i * 23} tone={i % 2 ? 'petal' : 'rose'} /></g>
            </g>
          );
        })}
      </svg>
    </div>
  );
}
