import type { CSSProperties } from 'react';
import { css } from 'styled-system/css';
import { castAt, SHADOWS } from '@/design-system';
import type { Puzzle } from '@/domain';
import { posKey } from '@/ui/components/grid/playLayout';
import { Garden } from '@/ui/paper-look/Garden';
import { PaperBlossom, PaperBud, PaperFlowerDefs } from '@/ui/paper-look/PaperFlowers';
import { useDrawingId } from '@/ui/paper-look/PaperSheet';
import { PaperSkyShapes } from '@/ui/paper-look/PaperSky';
import { PaperTree, TREE_PERCH } from '@/ui/paper-look/PaperTree';
import { BirdShapes } from './Bird';
import { ClueFace } from './ClueFace';
import { CELL, cellCentre, MARGIN, plant, popUpLayout, TILT } from './popUp';

const FACE = CELL - 2;
const FRAME = 3;
const BIRD = 1.28;

// As wide as its place, or as tall as the screen leaves it.
const stage = css({ position: 'relative', marginInline: 'auto', containerType: 'inline-size', userSelect: 'none' });
const layer = css({ position: 'absolute', overflow: 'visible' });
const letter = css({ fill: 'ws.cellInk', fontFamily: 'wsDisplay', fontWeight: 'medium', textAnchor: 'middle' });
const letterOnSeat = css({ fill: 'ws.onSeat', fontFamily: 'wsDisplay', fontWeight: 'medium', textAnchor: 'middle' });
const cellShade = css({ fill: 'ws.cellShade' });
const paper = css({ fill: 'ws.cell' });
// Seen only while it fades: the grid as it was played turns into its picture.
const green = css({ opacity: 0, fill: 'ws.cellSolved' });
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
  /** Seat of the player who found each letter, keyed as on the board; their colours take the place of the flowers. */
  readonly seatAt?: ReadonlyMap<string, number>;
  /** Just finished: its cells start in the green they were played in (see useFinale). */
  readonly fresh?: boolean;
  /** The letters found on a grid left unfinished: a definition is in flower once all its words are. */
  readonly found?: ReadonlySet<string>;
  /** Finished with letters revealed: closed buds stand for the flowers (ADR-0135). */
  readonly inBud?: boolean;
}

/** A finished grid, opened like a card: the board lies on its floor, the garden stands behind. Decoration: the words around it carry the facts. */
export function PopUpGrid({ puzzle, letters, seatAt, fresh = false, found, inBud = false }: PopUpGridProps) {
  const id = useDrawingId();
  const { board, eye, width, fold, height, seen } = popUpLayout(puzzle.width, puzzle.height);
  const { tree, treeInFlower, flowers } = plant(puzzle, found);
  const letterAt = new Map(letters.map((l) => [posKey(l.row, l.column), l.letter]));
  const left = (width - board.width) / 2;
  const floor = `M${at(seen(0, 0))}L${at(seen(board.width, 0))}L${at(seen(board.width, board.height), 4)}L${at(seen(0, board.height), 4)}z`;
  const treeSize = Math.min(board.width * 0.0035, 1.75);
  const foot = tree ? seen(cellCentre(tree.col), cellCentre(tree.row) + 1) : seen(board.width * 0.78, 0);
  const treeInBud = inBud || !treeInFlower;
  const perspective = `perspective(${((eye / width) * 100).toFixed(2)}cqw)`;
  const tilt = `rotateX(${TILT}deg)`;
  const whole = { inset: 0, width: '100%', height: '100%' };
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
      <svg data-floor="" data-perspective={perspective} data-tilt={tilt} data-cells={((board.width - 2 * MARGIN) / board.width).toFixed(5)} className={layer} style={{ left: percent(left, width), top: percent(fold, height), width: percent(board.width, width), height: percent(board.height, height), transformOrigin: '50% 0', transform: `${perspective} ${tilt}` }} viewBox={`0 0 ${board.width} ${board.height}`} fontSize="19">
        <rect width={board.width} height={board.height} style={{ fill: 'var(--colors-ws-pop-board)' }} />
        <path d={`M0 1H${board.width}`} strokeWidth="3" style={{ stroke: 'var(--colors-ws-pop-slot)' }} />
        {puzzle.cells.map((cell) => {
          const { row, col } = cell.position;
          const key = posKey(row, col);
          const [x, y] = [+(MARGIN + col * CELL + 1).toFixed(1), +(MARGIN + row * CELL + 1).toFixed(1)];
          if (cell.kind !== 'letter') return <ClueFace key={key} clues={cell.kind === 'definition' ? cell.clues : undefined} x={x} y={y} size={FACE} radius={3} />;
          const seat = seatAt?.get(key);
          return (
            <g key={key} data-seat={seat}>
              <rect className={cellShade} x={x - 1.4} y={y + 1.7} width={FACE} height={FACE} rx="3" />
              <rect className={seat === undefined ? paper : undefined} fill={seat === undefined ? undefined : `var(--colors-ws-seat${seat % 8})`} x={x} y={y} width={FACE} height={FACE} rx="3" />
              {fresh ? <rect data-green="" data-row={row} data-col={col} className={green} x={x} y={y} width={FACE} height={FACE} rx="3" /> : null}
              <text className={seat === undefined ? letter : letterOnSeat} x={x + FACE / 2} y={y + 20.8}>{letterAt.get(key)}</text>
            </g>
          );
        })}
      </svg>
      <svg className={layer} style={whole} viewBox={`0 0 ${width} ${height}`}>
        <PaperFlowerDefs prefix={id} />
        <g transform={`translate(${at(foot)}) scale(${treeSize.toFixed(3)})`}>
          <g data-tree="" {...(treeInBud ? {} : { 'data-flower': '' })} data-row={tree?.row} data-col={tree?.col}><PaperTree prefix={id} slim={treeSize > 1.1} inBud={treeInBud} /></g>
          <g data-bird=""><g transform={`translate(${TREE_PERCH.x} ${TREE_PERCH.y - 16 * BIRD}) scale(${BIRD})`}><CardBird glad={!treeInBud} /></g></g>
        </g>
        {seatAt ? null : flowers.map(({ row, col }, i) => {
          const { x, y, zoom } = seen(cellCentre(col), cellCentre(row));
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
