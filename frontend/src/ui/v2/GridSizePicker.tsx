import { css } from 'styled-system/css';
import { t } from '@/ui/i18n';
import { ChoiceTile, tiles } from '@/ui/page/ChoiceTile';
import { cell, clue, lines, mat } from './gridDrawing';

// Four squares + two landscape options, the same for a party and for a custom solo grid.
export const GRID_SIZES = [
  { width: 5, height: 5 },
  { width: 7, height: 7 },
  { width: 9, height: 9 },
  { width: 11, height: 11 },
  { width: 15, height: 12 },
  { width: 28, height: 20 },
] as const;

export interface GridSize {
  readonly width: number;
  readonly height: number;
}

const name = css({ fontFamily: 'wsDisplay', fontSize: '17px', fontWeight: 'semibold', '@media (max-width: 359px)': { fontSize: '14px' } });
// Every other cell of the first row and column holds a clue, as in a real grid, then one here and there.
const isClue = (x: number, y: number) => (x === 0 && y % 2 === 0) || (y === 0 && x % 2 === 0) || (x > 0 && y > 0 && (x * 7 + y * 11 + x * y * 5) % 17 < 2);
const upTo = (n: number) => Array.from({ length: n }, (_, i) => i);

/** A grid with the true number of cells, in a square of `size`, on its ground. Two paths and not a shape per cell: the largest has 560. */
export function DrawnGrid({ width, height, size }: GridSize & { readonly size: number }) {
  const step = size / Math.max(width, height);
  const [w, h] = [width * step, height * step];
  const clues = upTo(height).flatMap((y) => upTo(width).filter((x) => isClue(x, y)).map((x) => `M${x} ${y}h1v1h-1z`)).join('');
  const between = [...upTo(width + 1).map((x) => `M${x} 0v${height}`), ...upTo(height + 1).map((y) => `M0 ${y}h${width}`)].join('');
  return (
    <>
      <rect className={mat} x={-size * 0.06} y={-size * 0.06} width={w + size * 0.12} height={h + size * 0.12} rx={size * 0.08} />
      <rect className={cell} width={w} height={h} />
      <g transform={`scale(${step})`}>
        <path className={clue} d={clues} />
        <path className={lines} d={between} strokeWidth="0.14" />
      </g>
    </>
  );
}

function Drawing({ width, height }: GridSize) {
  const size = width > height ? 62 : 46;
  const drawn = (height / width) * size;
  return (
    <svg width={size + 8} height={drawn + 8} viewBox={`-4 -4 ${size + 8} ${drawn + 8}`} style={{ maxWidth: '100%' }}>
      <DrawnGrid width={width} height={height} size={size} />
    </svg>
  );
}

export function GridSizePicker({ value, onChange }: { readonly value?: GridSize; readonly onChange: (size: GridSize) => void }) {
  return (
    <div className={tiles} role="group" aria-label={t('lobby.waitingRoom.gridSizeLabel')}>
      {GRID_SIZES.map(({ width, height }) => (
        <ChoiceTile key={`${width}x${height}`} on={width === value?.width && height === value.height} onChoose={() => onChange({ width, height })} label={<span className={name}>{width} × {height}</span>}>
          <Drawing width={width} height={height} />
        </ChoiceTile>
      ))}
    </div>
  );
}
