import { Link } from '@tanstack/react-router';
import { LockSimple } from '@phosphor-icons/react';
import { css, cx } from 'styled-system/css';
import { BLOSSOM } from '@/design-system';
import { t } from '@/ui/i18n';
import type { WeekDay } from './homeModel';
import { focusable } from './homeStyles';

const cell = css({ position: 'relative', '--veil': 'token(colors.ws.action)', display: 'flex', alignItems: 'center', justifyContent: 'center', width: '44px', minHeight: '44px', padding: '8px 0', border: 0, borderRadius: '50%', bg: 'transparent', '&:is(a, button)': { cursor: 'pointer' }, color: 'ws.text', fontFamily: 'wsUi', fontSize: '14px', fontWeight: 'black', textDecoration: 'none' });
const roomyCell = css({ lg: { width: '60px', minHeight: '60px', fontSize: '16px' } });
const disc = css({ position: 'absolute', inset: '3px', borderRadius: '50%', bg: 'var(--day-disc, token(colors.ws.surface))', lg: { bg: 'color-mix(in srgb, token(colors.ws.line) 50%, token(colors.ws.surface))' } });
const todayRing = css({ boxShadow: 'inset 0 0 0 2.5px token(colors.ws.action)' });
const ring = css({ position: 'absolute', inset: '2px', borderRadius: '50%' });
const ringHole = css({ position: 'absolute', inset: '6px', borderRadius: '50%', bg: 'ws.surface' });
const petals = css({ position: 'absolute', inset: 0, width: '100%', height: '100%', fill: 'ws.action' });
const bud = css({ position: 'absolute', inset: 0, width: '100%', height: '100%', fill: 'ws.actionSoft', stroke: 'ws.action', strokeWidth: '2', strokeLinejoin: 'round', '& [data-sepals]': { fill: 'ws.action' } });
// Today's flower opens on a home that has just learnt of it; its number is written on the sky until then.
const opens = css({ '[data-blooms] &': { animation: 'wsFlowerIn token(durations.eclosion) token(easings.rebond) 160ms backwards' }, _motionReduce: { animation: 'none!' } });
const inkTurns = css({ '[data-blooms] &': { animation: 'wsInk token(durations.passage) linear 60ms backwards' }, _motionReduce: { animation: 'none!' } });
// Unseen inside its shape, the ground of a number still carries it when large text takes it past the edge.
const num = css({ position: 'relative', bg: 'var(--plate)' });
const roundedOff = css({ padding: '5px 3px', borderRadius: '6px', lg: { paddingBlock: '7px' } });
const onDisc = cx(roundedOff, css({ '--plate': 'var(--day-disc, token(colors.ws.surface))', lg: { '--plate': 'color-mix(in srgb, token(colors.ws.line) 50%, token(colors.ws.surface))' } }));
const onRing = cx(roundedOff, css({ '--plate': 'token(colors.ws.surface)' }));
const onBud = css({ '--plate': 'token(colors.ws.actionSoft)' });
// Lower than the others, or its corners would fill the gaps between the petals.
const onFlower = css({ padding: '0 3px', borderRadius: '6px', '--plate': 'token(colors.ws.action)', color: 'ws.onAction' });
const PLATES = { solved: onFlower, helped: onBud, started: onRing, none: onDisc } as const;
const lockedDisc = css({ position: 'absolute', inset: '3px', borderRadius: '50%', bg: 'color-mix(in srgb, token(colors.ws.marker) 45%, token(colors.ws.cell))', _dark: { bg: 'ws.surface' } });
const lockedNum = css({ position: 'relative', display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '1px', lineHeight: '1', color: 'ws.onMarker', _dark: { color: 'ws.marker' } });

/** A flower of five petals, whose size and colour are its place's. */
export function Petals({ className }: { readonly className?: string }) {
  return (
    <svg className={className} viewBox="-11.6 -11.9 23.2 23.2" preserveAspectRatio="none" aria-hidden="true">
      <path d={BLOSSOM.outline} />
    </svg>
  );
}

/** A closed bud, drawn otherwise than the flower so that colour is not all that tells them apart. */
function Bud() {
  return (
    <svg className={bud} viewBox="-21 -21 42 42" preserveAspectRatio="none" aria-hidden="true">
      <path d="M0 -20C8 -13.5 13.5 -6.5 13.5 2C13.5 11 8 16 0 16C-8 16 -13.5 11 -13.5 2C-13.5 -6.5 -8 -13.5 0 -20Z" />
      <path data-sepals="" d="M-15 5C-15 14 -9 20 0 20C9 20 15 14 15 5L7.5 13L0 9L-7.5 13Z" />
    </svg>
  );
}

function Shape({ day }: { readonly day: WeekDay }) {
  if (day.status === 'solved') return <Petals className={cx(petals, day.today && opens)} />;
  if (day.status === 'helped') return <Bud />;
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
  if (day.status === 'helped') return t('home.cell.aria.helped');
  return day.status === 'started' ? t('home.cell.aria.started', { pct: day.pct }) : t('home.cell.aria.todo');
}

/** One day's grid: a flower once finished, a bud if that took help, a ring while started, a plain disc before. */
export function DayCell({ day, roomy, onLocked }: {
  readonly day: WeekDay;
  /** Larger on a wide screen. */
  readonly roomy?: boolean;
  /** Set for a day kept for subscribers: choosing it opens the offer instead of the grid. */
  readonly onLocked?: () => void;
}) {
  const size = cx(cell, roomy && roomyCell);
  const named = `${day.label}${day.today ? t('home.cell.aria.today') : ''}`;
  if (onLocked) {
    return (
      <button type="button" className={cx(size, focusable)} aria-label={`${named}${t('home.cell.aria.locked')}`} onClick={onLocked}>
        <span className={lockedDisc} />
        <span className={lockedNum}><LockSimple size={12} weight="bold" aria-hidden="true" />{day.num}</span>
      </button>
    );
  }
  const face = <><Shape day={day} /><span className={cx(num, PLATES[day.status], day.status === 'solved' && day.today && inkTurns)}>{day.num}</span></>;
  if (!day.available) return <span className={size}>{face}</span>;
  return (
    <Link to="/play" search={day.today ? {} : { date: day.iso }} preload="intent" className={cx(size, focusable)} aria-label={`${named}${stateOf(day)}`}>
      {face}
    </Link>
  );
}
