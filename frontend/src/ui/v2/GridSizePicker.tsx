import { css } from 'styled-system/css';
import { t } from '@/ui/i18n';
import { ChoiceTile, tiles } from '@/ui/page/ChoiceTile';
import { SmallGrid } from './SmallGrid';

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
// The larger the grid, the more cells, and the words under it give the true size.
const DRAWN: Readonly<Record<number, readonly string[]>> = {
  5: ['#.', 'oo'],
  7: ['#..', 'ooo', '..#'],
  9: ['#...', 'oooo', '....', '..#.'],
  11: ['#....', 'ooooo', '.....', '...#.', '.....'],
  15: ['#...#.', 'oooooo', '......', '..#...', '......'],
  28: ['#...#..', 'ooooooo', '.......', '..#....', '.......'],
};

export function DrawnSize({ width: columns, size }: { readonly width: number; readonly size: number }) {
  return <SmallGrid rows={DRAWN[columns]!} width={size} />;
}

function Drawing({ width, height }: GridSize) {
  const size = width > height ? 66 : 48;
  const rows = DRAWN[width]!;
  const drawn = (size / rows[0]!.length) * rows.length;
  return (
    <svg width={size} height={drawn} viewBox={`0 0 ${size} ${drawn}`} style={{ maxWidth: '100%' }}>
      <DrawnSize width={width} size={size} />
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
