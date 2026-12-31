import { css, cx } from 'styled-system/css';
import type { LobbyMode } from '@/domain/game';
import { t } from '@/ui/i18n';
import { ChoiceTile } from '@/ui/page/ChoiceTile';
import { cell, clue } from '@/ui/v2/gridDrawing';

// Side by side, or one above the other once the words need the whole width.
const two = css({ display: 'flex', flexWrap: 'wrap', gap: '12px', '& > button': { flex: '1 1 0', minWidth: 'min-content', minHeight: '138px' } });
const name = css({ display: 'block', fontFamily: 'wsDisplay', fontSize: '19px', fontWeight: 'semibold', lineHeight: '23px' });
const detail = css({ display: 'block', color: 'ws.textMuted', fontSize: '14px', fontWeight: 'bold', lineHeight: '18px' });
// Without it, the open cells would not be seen on a white card.
const outlined = css({ stroke: 'ws.drawnEdge' });
const drawing = css({ display: 'block', maxWidth: '100%', height: 'auto' });

// '#' is a clue, '.' a cell still open, 0 to 2 the player who found the letter.
const SHARED = ['#00.', '11#2', '.221'];
const RACERS = [['#00', '00#', '00.'], ['#11', '11#', '...'], ['#22', '..#', '...']];
const SEATS: Record<string, string> = { 0: 'var(--colors-ws-seat0)', 1: 'var(--colors-ws-seat1)', 2: 'var(--colors-ws-seat2)' };

function Cells({ rows, step, onCard }: { readonly rows: readonly string[]; readonly step: number; readonly onCard: boolean }) {
  return rows.flatMap((row, y) => [...row].map((kind, x) => (
    <rect key={`${x}-${y}`} x={x * step + 0.75} y={y * step + 0.75} width={step - 1.5} height={step - 1.5} rx={step * 0.19} className={kind === '#' ? clue : kind === '.' ? cx(cell, onCard && outlined) : undefined} fill={SEATS[kind]} />
  )));
}

/** One grid in the colours of all, or a grid each. `onCard`: smaller, on the white card of a guest. */
export function ModeDrawing({ mode, onCard = false }: { readonly mode: LobbyMode; readonly onCard?: boolean }) {
  const [width, height] = mode === 'RACE' ? [106, 33] : [64, 48];
  const scale = onCard ? 0.8 : 1;
  return (
    <svg className={drawing} width={width * scale} height={height * scale} viewBox={`0 0 ${width} ${height}`} aria-hidden="true">
      {mode === 'RACE' ? RACERS.map((rows, i) => <g key={i} transform={`translate(${i * 36.5} 0)`}><Cells rows={rows} step={11} onCard={onCard} /></g>)
        : <Cells rows={SHARED} step={16} onCard={onCard} />}
    </svg>
  );
}

const CHOICES = [
  { mode: 'TOGETHER', title: 'v2.multiplayer.mode.together', sub: 'v2.multiplayer.mode.together.sub' },
  { mode: 'RACE', title: 'v2.multiplayer.mode.race', sub: 'v2.multiplayer.mode.race.sub' },
] as const;

export function ModePicker({ value, onChange }: { readonly value: LobbyMode; readonly onChange: (mode: LobbyMode) => void }) {
  return (
    <div className={two} role="group" aria-label={t('v2.multiplayer.mode.title')}>
      {CHOICES.map(({ mode, title, sub }) => (
        <ChoiceTile key={mode} on={mode === value} onChoose={() => onChange(mode)} label={<span><span className={name}>{t(title)}</span>{' '}<span className={detail}>{t(sub)}</span></span>}>
          <ModeDrawing mode={mode} />
        </ChoiceTile>
      ))}
    </div>
  );
}
