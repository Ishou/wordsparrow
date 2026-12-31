import { css, cx } from 'styled-system/css';
import { backdrop, farAway, skyFrame } from './homeStyles';
import { nightOnly, SkyBody } from './SkyBody';

const far = css({ position: 'absolute', insetInline: 0, top: 'calc(env(safe-area-inset-top) + 66px)', height: '330px', pointerEvents: 'none' });
const body = css({ position: 'absolute', top: '65px', right: '11px', width: '130px', height: '130px', 'html[data-arrival] &': { animation: 'wsBodyIn token(durations.eclosion) token(easings.arrive) calc(0ms - var(--arrived-for, 0ms)) backwards' }, _motionReduce: { animation: 'none!' }, lg: { top: '82px', right: 'calc(50% - 448px)', width: '176px', height: '176px' } });
const onPhone = css({ lg: { display: 'none' } });
const onWide = css({ display: 'none', lg: { display: 'block' } });
const starfield = css({ position: 'absolute', inset: 0, width: '100%', height: '100%' });

// Clear of the words, chips and button at every width.
const PHONE_STARS = [['58%', 34, 2], ['72%', 14, 1.4], ['93%', 78, 1.4], ['97%', 152, 1.4], ['88%', 250, 2], ['97%', 214, 1.4]] as const;
const WIDE_STARS = [['55%', 40, 2], ['60%', 118, 1.4], ['53%', 196, 1.4], ['66%', 238, 2], ['93%', 112, 1.4], ['74%', 262, 1.4], ['90%', 250, 2]] as const;

/** What stays behind the page while it scrolls: the sky down to the ground, then the sun or the moon and the stars. */
export function HomeBackdrop({ now, scrolled }: { readonly now: Date; readonly scrolled: boolean }) {
  return (
    <div className={skyFrame} aria-hidden="true">
      <div className={backdrop} />
      <div className={cx(far, farAway)} data-scrolled={scrolled}>
        <svg className={cx(starfield, nightOnly)}>
          <g className={onPhone}>{PHONE_STARS.map(([x, y, r]) => <circle key={y} cx={x} cy={y} r={r} fill="var(--colors-ws-star)" />)}</g>
          <g className={onWide}>{WIDE_STARS.map(([x, y, r]) => <circle key={y} cx={x} cy={y} r={r} fill="var(--colors-ws-star)" />)}</g>
        </svg>
        <SkyBody now={now} className={body} />
      </div>
    </div>
  );
}
