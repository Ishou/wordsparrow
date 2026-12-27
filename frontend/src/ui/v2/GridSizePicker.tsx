import { css, cx } from 'styled-system/css';
import { t } from '@/ui/i18n';

// Four squares + two landscape options, the same for a party and for a custom solo grid.
const GRID_SIZES = [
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

const sizeGroup = css({ display: 'flex', flexWrap: 'wrap', gap: '8px' });
const sizeOption = css({
  fontFamily: 'wsUi',
  fontSize: '15px',
  fontWeight: 'bold',
  color: 'ws.jadeInk',
  bg: 'ws.card',
  border: '1.6px solid token(colors.ws.jade)',
  borderRadius: '12px',
  padding: '9px 13px',
  cursor: 'pointer',
  _focusVisible: { outline: '3px solid token(colors.ws.sakuraRose)', outlineOffset: '2px' },
});
const sizeOptionActive = css({ bg: 'ws.jadeInk', color: 'ws.onJadeInk', borderColor: 'ws.jadeInk' });

export function GridSizePicker({ value, onChange }: { readonly value: GridSize; readonly onChange: (size: GridSize) => void }) {
  return (
    <div className={sizeGroup} role="group" aria-label={t('lobby.waitingRoom.gridSizeLabel')}>
      {GRID_SIZES.map((size) => {
        const active = size.width === value.width && size.height === value.height;
        return (
          <button
            key={`${size.width}x${size.height}`}
            type="button"
            className={cx(sizeOption, active ? sizeOptionActive : undefined)}
            aria-pressed={active}
            onClick={() => onChange(size)}
          >
            {size.width}×{size.height}
          </button>
        );
      })}
    </div>
  );
}
