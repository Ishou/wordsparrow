import { CaretLeft, CaretRight, LockSimple } from '@phosphor-icons/react';
import { css, cx } from 'styled-system/css';
import { breathes } from '@/design-system';
import { DayCell } from '@/ui/home/DayCell';
import { dayOf } from '@/ui/home/homeModel';
import { focusable, sinks } from '@/ui/home/homeStyles';
import { t } from '@/ui/i18n';
import { partsAppear, roundButton } from '@/ui/page/pageStyles';
import { dayMonthFr, monthGrid, monthOf, type DayInfo } from '@/ui/v2/dailyCalendarModel';
import { finishedCount, firstFreeDay, monthName } from './gridsText';
import { sectionTitle } from './gridsStyles';

const card = css({ display: 'flex', flexDirection: 'column', gap: '12px', lg: { gap: '14px', padding: '24px 30px 22px', '--ring': 'token(colors.ws.focus)', borderRadius: 'wsPanel', bg: 'ws.surface', color: 'ws.text', boxShadow: 'wsCard' } });
const head = css({ display: 'flex', alignItems: 'center', gap: '8px' });
const names = css({ flex: 1, minWidth: 0 });
const count = css({ margin: '1px 0 0', fontSize: '14px', fontWeight: 'bold', lineHeight: '20px' });
const monthButton = css({ lg: { '&:not(:disabled)': { bg: 'ws.button', boxShadow: 'wsOnCard' } } });
// Solves (width / 7 - day) / 2 = -1 px (-2 px for larger days): the first and last go 1 px past the first stroke of the title, never past the screen.
const PAST = { phone: 'min(100% / 12 - 21px, 50vw - 50% - 8px)', computer: 'calc(100% / 12 - 29.2px)' };
// On the narrowest phones the grid runs into the page margins so that each day stays 44 px wide.
const table = css({ '--beside': '7px', '--under': '3px', '@media (max-width: 389px)': { '--beside': '2px' }, '@media (max-width: 359px)': { '--beside': '0px' }, '--past': PAST.phone, width: 'calc(100% + 2 * var(--past))', marginInline: 'calc(-1 * var(--past))', borderSpacing: 0, tableLayout: 'fixed', '@media (max-width: 347px)': { '--past': '14px' }, '& th': { padding: '0 0 3px', fontSize: '13px', fontWeight: 'black' }, '& td': { padding: '0 0 3px' }, lg: { '--past': PAST.computer, '& td': { paddingBottom: '6px' } } });
const slot = css({ display: 'flex', alignItems: 'center', justifyContent: 'center' });
const noGrid = css({ minHeight: '44px', fontSize: '14px', fontWeight: 'bold', lg: { color: 'ws.textMuted', minHeight: '60px', fontSize: '16px' } });
const offer = css({ '--veil': 'token(colors.ws.action)', display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '10px', minHeight: '54px', marginInline: '-3px', padding: '8px 14px', border: 0, borderRadius: 'wsCard', bg: 'ws.surface', boxShadow: 'wsCard', lg: { bg: 'ws.button', boxShadow: 'wsOnCard' }, color: 'ws.text', fontFamily: 'wsUi', fontSize: '14px', fontWeight: 'bold', textAlign: 'left', cursor: 'pointer' });
const tag = css({ display: 'inline-flex', alignItems: 'center', gap: '5px', padding: '5px 10px', borderRadius: 'wsTagLarge', bg: 'ws.markerSoft', color: 'ws.onMarkerSoft', fontSize: '13px', fontWeight: 'black', whiteSpace: 'nowrap' });
const pulse = css({ borderRadius: 'wsRow', width: '38px', height: '38px', margin: '3px', bg: 'ws.surface', opacity: 0.6, '--breath': '0.35', lg: { width: '54px', height: '54px', bg: 'ws.line' } });
const pulseTitle = css({ height: '44px' });

const WEEKDAYS = ['lundi', 'mardi', 'mercredi', 'jeudi', 'vendredi', 'samedi', 'dimanche'];

export interface MonthCalendarProps {
  readonly month: string;
  readonly todayIso: string;
  readonly infos: ReadonlyMap<string, DayInfo>;
  /** Absent at either end of the archive. */
  readonly onPrev?: () => void;
  readonly onNext?: () => void;
  /** Its placeholder was on screen first. */
  readonly waited?: boolean;
  /** Opens the subscription offer. */
  readonly onLocked: () => void;
}

/** One month of daily grids: a flower per finished day, or a bud after some help, a ring per started one, a lock on those kept for subscribers. */
export function MonthCalendar({ month, todayIso, infos, waited, onPrev, onNext, onLocked }: MonthCalendarProps) {
  const ofMonth = [...infos.values()].filter(({ summary }) => monthOf(summary.date) === month);
  const anyLocked = [...infos.values()].some(({ status }) => status === 'paywalled');
  return (
    <section className={cx(card, waited && partsAppear)}>
      <div className={head}>
        <div className={names} aria-live="polite">
          <h2 className={sectionTitle}>{monthName(month, todayIso)}</h2>
          <p className={count}>{finishedCount(ofMonth.filter(({ status, helped }) => status === 'done' && !helped).length)}</p>
        </div>
        <button type="button" className={cx(roundButton, monthButton, focusable)} aria-label={t('v2.calendar.prevMonth')} disabled={!onPrev} onClick={onPrev}><CaretLeft size={20} weight="bold" aria-hidden="true" /></button>
        <button type="button" className={cx(roundButton, monthButton, focusable)} aria-label={t('v2.calendar.nextMonth')} disabled={!onNext} onClick={onNext}><CaretRight size={20} weight="bold" aria-hidden="true" /></button>
      </div>
      <table className={table}>
        <thead><tr>{WEEKDAYS.map((day) => <th key={day} scope="col" abbr={day}>{day.charAt(0).toUpperCase()}</th>)}</tr></thead>
        <tbody>
          {monthGrid(month).map((week, w) => (
            <tr key={w}>
              {week.map((cell, d) => {
                if (cell === null) return <td key={d} />;
                const info = infos.get(cell.iso);
                return (
                  <td key={d}>
                    {info ? (
                      <div className={slot}><DayCell roomy day={dayOf(cell.iso, info, info.today)} onLocked={info.status === 'paywalled' ? onLocked : undefined} /></div>
                    ) : (
                      <div className={cx(slot, noGrid)}>{cell.dayOfMonth}</div>
                    )}
                  </td>
                );
              })}
            </tr>
          ))}
        </tbody>
      </table>
      {anyLocked ? (
        <button type="button" className={cx(offer, focusable, sinks)} onClick={onLocked}>
          {t('grids.offer.before', { date: dayMonthFr(firstFreeDay(todayIso)) })}
          <span className={tag}><LockSimple size={14} weight="bold" aria-hidden="true" />{t('grids.offer.tag')}</span>
        </button>
      ) : null}
    </section>
  );
}

/** Stands where the calendar will be, at the same size. */
export function MonthCalendarLoading() {
  return (
    <section className={card} role="status" aria-busy="true" aria-label={t('v2.grilles.loading')}>
      <div className={pulseTitle} />
      <table className={table} aria-hidden="true">
        <tbody>
          {Array.from({ length: 5 }, (_, w) => (
            <tr key={w}>{WEEKDAYS.map((day) => <td key={day}><div className={slot}><span className={cx(pulse, breathes)} /></div></td>)}</tr>
          ))}
        </tbody>
      </table>
    </section>
  );
}
