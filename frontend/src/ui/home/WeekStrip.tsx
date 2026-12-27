import { Link } from '@tanstack/react-router';
import { LockSimple } from '@phosphor-icons/react';
import { css, cx } from 'styled-system/css';
import { t } from '@/ui/i18n';
import type { WeekDay } from './homeModel';
import { focusable } from './homeStyles';

// On the narrowest phones the row runs into the page margins so that each day stays 44 px wide.
const row = css({ display: 'flex', justifyContent: 'space-between', listStyle: 'none', margin: 0, padding: 0, '@media (max-width: 343px)': { marginInline: '-13px' } });
const col = css({ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '4px', fontFamily: 'wsUi', fontSize: '12px', fontWeight: 'black', lineHeight: '16px', color: 'ws.text' });
const dot = css({ position: 'relative', display: 'flex', alignItems: 'center', justifyContent: 'center', width: '44px', height: '44px', padding: 0, border: 0, borderRadius: '50%', bg: 'transparent', '&:is(a, button)': { cursor: 'pointer' }, color: 'ws.text', fontFamily: 'wsUi', fontSize: '14px', fontWeight: 'black', textDecoration: 'none' });
const disc = css({ position: 'absolute', inset: '3px', borderRadius: '50%', bg: 'ws.surface', lg: { bg: 'color-mix(in srgb, token(colors.ws.line) 50%, token(colors.ws.surface))' } });
const todayRing = css({ boxShadow: 'inset 0 0 0 2.5px token(colors.ws.action)' });
const ring = css({ position: 'absolute', inset: '2px', borderRadius: '50%' });
const ringHole = css({ position: 'absolute', inset: '6px', borderRadius: '50%', bg: 'ws.surface' });
const petals = css({ position: 'absolute', inset: 0, fill: 'ws.action' });
const num = css({ position: 'relative' });
const onFlower = css({ position: 'relative', color: 'ws.onAction' });
const lock = css({ position: 'absolute', right: '-1px', bottom: '-1px', display: 'flex', alignItems: 'center', justifyContent: 'center', width: '18px', height: '18px', borderRadius: '50%', bg: 'ws.marker', color: 'ws.onMarker' });

function Shape({ day }: { readonly day: WeekDay }) {
  if (day.status === 'solved') {
    return (
      <svg className={petals} width="44" height="44" viewBox="-21 -21 42 42" aria-hidden="true">
        {[0, 72, 144, 216, 288].map((a) => <circle key={a} cy="-9.4" r="9.6" transform={`rotate(${a})`} />)}
        <circle r="11" />
      </svg>
    );
  }
  if (day.status === 'started') {
    return (
      <>
        <span className={ring} style={{ background: `conic-gradient(var(--colors-ws-action) ${day.pct}%, var(--colors-ws-action-soft) 0)` }} />
        <span className={ringHole} />
      </>
    );
  }
  return <span className={cx(disc, day.today && todayRing)} />;
}

function stateOf(day: WeekDay): string {
  if (day.status === 'solved') return t('home.cell.aria.solved');
  return day.status === 'started' ? t('home.cell.aria.started', { pct: day.pct }) : t('home.cell.aria.todo');
}

export function WeekStrip({ days, lockedDays, onLockedDay }: {
  readonly days: ReadonlyArray<WeekDay>;
  /** ISO dates kept for subscribers; choosing one opens the offer instead of the grid. */
  readonly lockedDays?: ReadonlySet<string>;
  readonly onLockedDay?: (iso: string) => void;
}) {
  return (
    <ul className={row}>
      {days.map((day) => {
        const face = <><Shape day={day} /><span className={day.status === 'solved' ? onFlower : num}>{day.num}</span></>;
        const named = `${day.label}${day.today ? t('home.cell.aria.today') : ''}`;
        return (
          <li key={day.iso} className={col}>
            <span aria-hidden="true">{day.letter}</span>
            {lockedDays?.has(day.iso) ? (
              <button type="button" className={cx(dot, focusable)} aria-label={`${named}${t('home.cell.aria.locked')}`} onClick={() => onLockedDay?.(day.iso)}>
                {face}
                <span className={lock}><LockSimple size={11} weight="bold" aria-hidden="true" /></span>
              </button>
            ) : day.available ? (
              <Link to="/play" search={day.today ? {} : { date: day.iso }} preload="intent" className={cx(dot, focusable)} aria-label={`${named}${stateOf(day)}`}>
                {face}
              </Link>
            ) : (
              <span className={dot}>{face}</span>
            )}
          </li>
        );
      })}
    </ul>
  );
}
