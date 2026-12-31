import type { ReactNode } from 'react';
import { css, cx } from 'styled-system/css';
import { AUTHORED, gridFill, type AuthoredEntry, type GridFill } from '@/domain';
import { t } from '@/ui/i18n';
import { button, pastWords, primary } from '@/ui/page/pageStyles';
import { plainCard } from '@/ui/player/SettingsRow';

const card = cx(plainCard, pastWords, css({ padding: '16px' }));
const line = css({ display: 'flex', alignItems: 'center', gap: '16px', marginBottom: '14px', lg: { flexDirection: 'column', alignItems: 'stretch', gap: '12px' } });
const drawing = css({ flex: 'none', width: '100px', height: '90px', marginLeft: '-1px', borderRadius: 'wsPicture', bg: 'ws.dayTile', lg: { width: '100%', height: 'auto' } });
const name = css({ margin: 0, fontFamily: 'wsDisplay', fontSize: '20px', fontWeight: 'semibold', lineHeight: '24px' });
const detail = css({ margin: '2px 0 0', fontSize: '15px', fontWeight: 'bold', lineHeight: '20px', color: 'ws.textMuted', lg: { minHeight: '40px' } });
const unseen = css({ srOnly: true });
const clueFill = css({ fill: 'ws.thumbClue' });
const taken = css({ fill: 'ws.thumbLetter' });
const free = css({ fill: 'ws.thumbEmpty' });

// One cell per letter there is room for, and a clue cell every sixth: the drawing is full when the grid is.
const SHAPES: Record<GridFill, { readonly columns: number; readonly rows: number }> = {
  small: { columns: 8, rows: 6 },
  medium: { columns: 9, rows: 8 },
  large: { columns: 10, rows: 9 },
};
const CLUE_EVERY = 6;
const PITCH = 10;

function Drawing({ size, letters }: { readonly size: GridFill; readonly letters: number }) {
  const { columns, rows } = SHAPES[size];
  return (
    <svg className={drawing} viewBox="0 0 100 90" aria-hidden="true">
      <g transform={`translate(${(100 - columns * PITCH) / 2} ${(90 - rows * PITCH) / 2})`}>
        {Array.from({ length: columns * rows }, (_, i) => {
          const nth = i - Math.floor(i / CLUE_EVERY) - 1;
          return <rect key={i} x={(i % columns) * PITCH + 0.6} y={Math.floor(i / columns) * PITCH + 0.6} width="8.8" height="8.8" rx="2" className={i % CLUE_EVERY === 0 ? clueFill : nth < letters ? taken : free} />;
        })}
      </g>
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
        <Drawing size={size} letters={letters} />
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
