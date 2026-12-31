import { css } from 'styled-system/css';
import { t } from '@/ui/i18n';
import { ChoiceTile, tiles } from '@/ui/page/ChoiceTile';
import { cell, clue } from './gridDrawing';

// Four squares + two landscape options, the same for a party and for a custom solo grid; the drawing gives the shape, not the exact cells.
export const GRID_SIZES = [
  { width: 5, height: 5, rows: ['#.', '..'] },
  { width: 7, height: 7, rows: ['#.#', '...', '.#.'] },
  { width: 9, height: 9, rows: ['#.#.', '....', '#...', '...#'] },
  { width: 11, height: 11, rows: ['.#.#.', '.....', '#....', '...#.', '.#...'] },
  { width: 15, height: 12, rows: ['#.#.#.', '......', '...#..', '#.....', '.....#'] },
  { width: 28, height: 20, rows: ['#.#..#..', '........', '...#...#', '#.......', '.....#..', '..#.....'] },
] as const;

export interface GridSize {
  readonly width: number;
  readonly height: number;
}

const name = css({ fontFamily: 'wsDisplay', fontSize: '17px', fontWeight: 'semibold' });
// Said for the night too: without it, the order of the stylesheet decides between this and `cell`.
const word = css({ '[aria-pressed=true] &': { fill: 'ws.drawnWord', _dark: { fill: 'ws.drawnWord' } } });
const STEP = 8;

export function DrawnCells({ rows }: { readonly rows: readonly string[] }) {
  return rows.map((row, y) => [...row].map((kind, x) => (
    <rect key={`${x}-${y}`} x={x * STEP + 0.6} y={y * STEP + 0.6} width="6.8" height="6.8" rx="1.9" className={kind === '#' ? clue : y === 1 ? `${cell} ${word}` : cell} />
  )));
}

function Drawing({ rows }: { readonly rows: readonly string[] }) {
  const width = rows[0].length * STEP;
  const height = rows.length * STEP;
  return (
    <svg width={width} height={height} viewBox={`0 0 ${width} ${height}`}>
      <DrawnCells rows={rows} />
    </svg>
  );
}

export function GridSizePicker({ value, onChange }: { readonly value?: GridSize; readonly onChange: (size: GridSize) => void }) {
  return (
    <div className={tiles} role="group" aria-label={t('lobby.waitingRoom.gridSizeLabel')}>
      {GRID_SIZES.map(({ width, height, rows }) => (
        <ChoiceTile key={`${width}x${height}`} on={width === value?.width && height === value.height} onChoose={() => onChange({ width, height })} label={<span className={name}>{width} × {height}</span>}>
          <Drawing rows={rows} />
        </ChoiceTile>
      ))}
    </div>
  );
}
