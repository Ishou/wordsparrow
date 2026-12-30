import { useId, useState, type CSSProperties } from 'react';
import { css, cx } from 'styled-system/css';
import { Defs } from './HomeGreetingArt';
import type { DayStatus } from './homeModel';

// The bird flies in from beyond the edge, which must not let the page scroll sideways.
const layer = css({ position: 'absolute', inset: 0, overflowX: 'clip', pointerEvents: 'none', '--k': '1', lg: { '--k': '1.45' } });
const bough = css({ position: 'absolute', left: 0, bottom: 'calc(12px * var(--k))', width: '100%', height: 'calc(34px * var(--k))' });
const perch = css({ position: 'absolute', transform: 'translateX(-50%)', left: 'calc(8.7% + 13.77% * var(--i))', bottom: 'calc(var(--y) * var(--k))', width: 'calc(var(--s) * var(--k))', height: 'calc(var(--s) * var(--k))', lg: { left: 'calc(11.7% + 12.75% * var(--i))' } });

const flower = css({ 'html[data-arrival] &': { animation: 'wsFlowerIn token(durations.eclosion) token(easings.rebond) var(--lag, calc(60ms * var(--i))) backwards' }, _motionReduce: { animation: 'none!' } });
// A bud is on the prerendered page already; a finished day only opens once the app knows it.
const bud = css({ '--lag': 'calc(60ms * var(--i) - var(--arrived-for, 0ms))' });
const todayFlower = css({ '[data-blooms] &': { animation: 'wsFlowerIn token(durations.eclosion) token(easings.rebond) 160ms backwards' } });
const petal = css({ opacity: 0, '[data-blooms] &': { animation: 'wsPetalFalls token(durations.fete) token(easings.part) 420ms' }, _motionReduce: { animation: 'none!' } });
const bird = css({
  pointerEvents: 'auto', '--from-today': '7.3vw', lg: { '--from-today': '6.76vw' },
  'html[data-arrival] &': { animation: 'wsBirdIn token(durations.eclosion) token(easings.arrive) calc(180ms - var(--arrived-for, 0ms)) backwards' },
  '[data-blooms] &': { animation: 'wsBirdMoves token(durations.eclosion) token(easings.arrive) backwards' },
  _motionReduce: { animation: 'none!' },
});
// On its own layer: ending a hop must not start the flight again.
const hopping = css({ transformBox: 'fill-box', transformOrigin: 'center', animation: 'wsBirdHops token(durations.eclosion) token(easings.arrive)' });

// Height of each day's flower above the bottom of the card, following the bough.
const FLOWER_Y = [11, 17.1, 19.6, 17.4, 12.5, 8.8, 9.5];

function place(i: number, y: number, size: number) {
  return { '--i': i, '--y': `${y}px`, '--s': `${size}px` } as CSSProperties;
}

/** Decoration only (ADR-0129): the week strip carries the same facts in words. */
export function HomeSkyArt({ week }: { readonly week: ReadonlyArray<DayStatus> }) {
  const id = useId();
  const p = `${id.replace(/:/g, '')}-`;
  const days = Array.from({ length: 7 }, (_, i) => week[i] ?? 'none');
  const [hops, setHops] = useState(false);
  const todayDone = days[6] === 'solved';
  return (
    <div className={layer} aria-hidden="true">
      <svg width="0" height="0" style={{ position: 'absolute' }}><Defs p={p} /></svg>
      <svg className={bough} viewBox="0 0 390 34" preserveAspectRatio="none">
        <path fill="#5A3C2C" d="M-14 18.6 C-0 17.0 42 11.0 70 8.7 C97 6.3 125 4.2 153 4.5 C181 4.8 209 8.6 237 10.4 C265 12.2 293 15.6 320 15.5 C348 15.4 390 10.9 404 10.0 L404 16.8 C390 17.9 348 23.1 320 23.6 C293 24.1 265 21.2 237 19.8 C209 18.4 181 15.0 153 15.1 C125 15.2 97 17.8 70 20.6 C42 23.4 -0 29.9 -14 31.8 Z" />
        <path fill="none" stroke="#8A624A" strokeWidth="1.6" opacity="0.7" vectorEffect="non-scaling-stroke" d="M-14 22.0 C-0 20.3 42 14.3 70 11.8 C97 9.4 125 7.1 153 7.3 C181 7.5 209 11.2 237 12.9 C265 14.6 293 17.8 320 17.6 C348 17.4 390 12.8 404 11.8" />
      </svg>
      {days.map((status, i) => {
        // The bird sits where today's flower will open.
        if (i === 6 && !todayDone) return null;
        return (
          <svg key={i} className={cx(perch, flower, status === 'solved' ? i === 6 && todayFlower : bud)} style={place(i, FLOWER_Y[i], 50)} viewBox="0 0 50 50" data-bloom={status}>
            {status === 'solved' ? (
              <>
                <use href={`#${p}leaf`} x="35" y="13.7" width="15" height="15" />
                <use href={`#${p}bl`} width="50" height="50" />
              </>
            ) : status === 'helped' ? (
              <>
                <use href={`#${p}leaf`} x="33" y="14.7" width="14" height="14" />
                <use href={`#${p}bud`} x="7" y="1" width="36" height="36" />
              </>
            ) : status === 'started' ? (
              <use href={`#${p}bud`} x="9" y="3.6" width="32" height="32" />
            ) : (
              <use href={`#${p}bud`} x="16.5" y="15.1" width="17" height="17" />
            )}
          </svg>
        );
      })}
      {todayDone ? <svg className={cx(perch, petal)} style={place(6, 18, 30)} viewBox="0 0 28 28"><use href={`#${p}blp`} /></svg> : null}
      <svg data-bird onPointerUp={() => setHops(true)} onAnimationEnd={() => setHops(false)} className={cx(perch, bird)} style={todayDone ? place(5.44, 19.1, 40) : place(5.97, 15, 58)} viewBox="0 0 64 64">
        <g className={hops ? hopping : undefined}><use href={`#${p}bird`} width="64" height="64" /></g>
      </svg>
    </div>
  );
}
