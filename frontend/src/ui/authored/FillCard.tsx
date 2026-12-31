import type { ReactNode } from 'react';
import { css, cx } from 'styled-system/css';
import { AUTHORED, gridFill, type AuthoredEntry, type GridFill } from '@/domain';
import { t } from '@/ui/i18n';
import { button, pastWords, primary } from '@/ui/page/pageStyles';
import { plainCard } from '@/ui/player/SettingsRow';
import { filledPlaces } from '@/ui/v2/gridDrawing';
import { SmallGrid } from '@/ui/v2/SmallGrid';

const card = cx(plainCard, pastWords, css({ padding: '16px' }));
const line = css({ display: 'flex', alignItems: 'center', gap: '16px', marginBottom: '14px', lg: { flexDirection: 'column', alignItems: 'stretch', gap: '12px' } });
const drawing = css({ flex: 'none', width: '100px', height: '90px', marginLeft: '-1px', borderRadius: 'wsPicture', bg: 'ws.dayTile', lg: { width: '100%', height: 'auto' } });
const name = css({ margin: 0, fontFamily: 'wsDisplay', fontSize: '20px', fontWeight: 'semibold', lineHeight: '24px' });
const detail = css({ margin: '2px 0 0', fontSize: '15px', fontWeight: 'bold', lineHeight: '20px', color: 'ws.textMuted', lg: { minHeight: '40px' } });
const unseen = css({ srOnly: true });

// The drawing is full when the grid is: '.' is a place for letters.
const SHAPES: Record<GridFill, readonly string[]> = {
  small: ['#...', '....', '..#.'],
  medium: ['#....', '.....', '...#.', '.....'],
  large: ['#...#.', '......', '..#...', '......', '......'],
};
const ACROSS = 80;

/** `share`: how much of the room is taken, from 0 to 1 and beyond. */
function Drawing({ size, share }: { readonly size: GridFill; readonly share: number }) {
  const shape = SHAPES[size];
  const columns = shape[0]!.length;
  const places = [...shape.join('')].filter((kind) => kind === '.').length;
  let left = filledPlaces(share, places);
  const rows = shape.map((row) => row.replaceAll('.', () => (left-- > 0 ? 'o' : '-')));
  return (
    <svg className={drawing} viewBox="0 0 100 90" aria-hidden="true">
      <g transform={`translate(${(100 - ACROSS) / 2} ${(90 - (ACROSS / columns) * rows.length) / 2})`}><SmallGrid rows={rows} width={ACROSS} /></g>
    </svg>
  );
}

/** How much of a grid the words take, and the way to make it. */
export function FillCard({ ready, writing, again = false, onCreate, onMissing, children }: {
  readonly ready: readonly AuthoredEntry[];
  /** The word being typed takes room at once, before it has a clue. */
  readonly writing?: string;
  /** The server had too much to do the last time. */
  readonly again?: boolean;
  readonly onCreate: () => void;
  /** Pressed too soon. */
  readonly onMissing: () => void;
  readonly children?: ReactNode;
}) {
  const { size, room, letters, full, tight } = gridFill([...ready.map(({ word }) => word), writing ?? '']);
  const missing = AUTHORED.minEntries - ready.length;
  return (
    <div className={card}>
      <div className={line}>
        <Drawing size={size} share={letters / room} />
        <div>
          <p className={name}>{t(full ? 'authored.fill.full' : `authored.fill.${size}`)}</p>
          <p id="authored-missing" className={detail}>{ready.length === 0 ? t('authored.fill.start') : missing > 0 ? t('authored.fill.missing', { count: missing }) : tight ? t('authored.fill.tight') : t('authored.fill.ready', { count: ready.length })}</p>
        </div>
      </div>
      <span className={unseen} role="progressbar" aria-label={t('authored.fill.aria')} aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round((letters / room) * 100)} />
      <button type="button" className={cx(button, primary)} onClick={missing > 0 ? onMissing : onCreate} aria-disabled={missing > 0 || undefined} aria-describedby="authored-missing">{t(again ? 'common.retry' : 'authored.create')}</button>
      {children}
    </div>
  );
}
