import { useId, type CSSProperties } from 'react';
import { css, cx } from 'styled-system/css';
import { Defs } from './HomeGreetingArt';
import type { DayStatus } from './homeModel';
import { farBody, farStars } from './homeStyles';
import { nightOnly, SkyBody } from './SkyBody';

const layer = css({ position: 'absolute', inset: 0, overflow: 'hidden', borderRadius: 'inherit', pointerEvents: 'none', '--k': '1', lg: { '--k': '1.45' } });
const body = css({ position: 'absolute', top: '65px', right: '11px', width: '130px', height: '130px', lg: { top: '82px', right: 'calc(50% - 448px)', width: '176px', height: '176px' } });
const onPhone = css({ lg: { display: 'none' } });
const onWide = css({ display: 'none', lg: { display: 'block' } });
const starfield = css({ position: 'absolute', inset: 0, width: '100%', height: '100%' });

const bough = css({ position: 'absolute', left: 0, bottom: 'calc(12px * var(--k))', width: '100%', height: 'calc(34px * var(--k))' });
const perch = css({ position: 'absolute', transform: 'translateX(-50%)', left: 'calc(8.7% + 13.77% * var(--i))', bottom: 'calc(var(--y) * var(--k))', width: 'calc(var(--s) * var(--k))', height: 'calc(var(--s) * var(--k))', lg: { left: 'calc(11.7% + 12.75% * var(--i))' } });

// Clear of the words, chips and button at every width.
const PHONE_STARS = [['58%', 34, 2], ['72%', 14, 1.4], ['93%', 78, 1.4], ['97%', 152, 1.4], ['88%', 250, 2], ['97%', 214, 1.4]] as const;
const WIDE_STARS = [['55%', 40, 2], ['60%', 118, 1.4], ['53%', 196, 1.4], ['66%', 238, 2], ['93%', 112, 1.4], ['74%', 262, 1.4], ['90%', 250, 2]] as const;
// Height of each day's flower above the bottom of the card, following the bough.
const FLOWER_Y = [11, 17.1, 19.6, 17.4, 12.5, 8.8, 9.5];

function place(i: number, y: number, size: number) {
  return { '--i': i, '--y': `${y}px`, '--s': `${size}px` } as CSSProperties;
}

/** Decoration only (ADR-0129): the week strip carries the same facts in words. */
export function HomeSkyArt({ now, week }: { readonly now: Date; readonly week: ReadonlyArray<DayStatus> }) {
  const id = useId();
  const p = `${id.replace(/:/g, '')}-`;
  const days = Array.from({ length: 7 }, (_, i) => week[i] ?? 'none');
  const todayDone = days[6] === 'solved';
  return (
    <div className={layer} aria-hidden="true">
      <svg width="0" height="0" style={{ position: 'absolute' }}><Defs p={p} /></svg>
      <svg className={cx(starfield, nightOnly, farStars)}>
        <g className={onPhone}>{PHONE_STARS.map(([x, y, r]) => <circle key={y} cx={x} cy={y} r={r} fill="#E9E2BD" />)}</g>
        <g className={onWide}>{WIDE_STARS.map(([x, y, r]) => <circle key={y} cx={x} cy={y} r={r} fill="#E9E2BD" />)}</g>
      </svg>
      <SkyBody now={now} className={cx(body, farBody)} />
      <svg className={bough} viewBox="0 0 390 34" preserveAspectRatio="none">
        <path fill="#5A3C2C" d="M-14 18.6 C-0 17.0 42 11.0 70 8.7 C97 6.3 125 4.2 153 4.5 C181 4.8 209 8.6 237 10.4 C265 12.2 293 15.6 320 15.5 C348 15.4 390 10.9 404 10.0 L404 16.8 C390 17.9 348 23.1 320 23.6 C293 24.1 265 21.2 237 19.8 C209 18.4 181 15.0 153 15.1 C125 15.2 97 17.8 70 20.6 C42 23.4 -0 29.9 -14 31.8 Z" />
        <path fill="none" stroke="#8A624A" strokeWidth="1.6" opacity="0.7" vectorEffect="non-scaling-stroke" d="M-14 22.0 C-0 20.3 42 14.3 70 11.8 C97 9.4 125 7.1 153 7.3 C181 7.5 209 11.2 237 12.9 C265 14.6 293 17.8 320 17.6 C348 17.4 390 12.8 404 11.8" />
      </svg>
      {days.map((status, i) => {
        // The bird sits where today's flower will open.
        if (i === 6 && !todayDone) return null;
        return (
          <svg key={i} className={perch} style={place(i, FLOWER_Y[i], 50)} viewBox="0 0 50 50" data-bloom={status}>
            {status === 'solved' ? (
              <>
                <use href={`#${p}leaf`} x="35" y="13.7" width="15" height="15" />
                <use href={`#${p}bl`} width="50" height="50" />
              </>
            ) : status === 'started' ? (
              <use href={`#${p}bud`} x="9" y="3.6" width="32" height="32" />
            ) : (
              <use href={`#${p}bud`} x="16.5" y="15.1" width="17" height="17" />
            )}
          </svg>
        );
      })}
      <svg className={perch} style={todayDone ? place(5.44, 19.1, 40) : place(5.97, 15, 58)} viewBox="0 0 64 64">
        <use href={`#${p}bird`} width="64" height="64" />
      </svg>
    </div>
  );
}
