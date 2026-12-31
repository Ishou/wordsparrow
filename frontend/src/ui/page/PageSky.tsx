import { useId } from 'react';
import { css, cx } from 'styled-system/css';
import { drifts, farAway, followsSky, skyFrame } from '@/ui/home/homeStyles';
import { nightOnly, SkyBody } from '@/ui/home/SkyBody';
import { Bough } from './Bough';

const ground = css({
  position: 'absolute', insetInline: 0, top: 0, height: 'calc(100% + 360px)', pointerEvents: 'none',
  bgImage: 'linear-gradient(token(colors.ws.skyTop), token(colors.ws.skyMid) 90px, token(colors.ws.pageTop) 200px, token(colors.ws.pageBottom))',
});
const phone = css({ position: 'absolute', insetInline: 0, top: 0, height: '120px', pointerEvents: 'none', lg: { display: 'none' } });
const phoneBody = css({ position: 'absolute', top: 'calc(env(safe-area-inset-top) + 1px)', right: 'max(3px, calc(50% - 297px))', width: '98px', height: '98px' });
const wide = css({ position: 'absolute', inset: 0, pointerEvents: 'none', display: 'none', lg: { display: 'block' } });
const corner = css({ position: 'absolute', inset: 0, pointerEvents: 'none' });
const besideColumn = css({ position: 'absolute', top: '96px', left: 'calc(50% + 336px)', width: '150px', height: '150px' });
const besideWideColumn = css({ position: 'absolute', top: '24px', right: 'max(12px, calc(50% - 716px))', width: '140px', height: '140px' });
const field = css({ position: 'absolute', inset: 0, width: '100%', height: '100%' });

const PHONE_STARS = [['38%', 14, 1.4], ['59%', 9, 2], ['67%', 30, 1.4], ['73%', 64, 2], ['49%', 71, 1.4], ['95%', 24, 1.4], ['4%', 90, 1.4]] as const;
const WIDE_STARS = [['4%', '19%', 2], ['11%', '34%', 1.4], ['17%', '12%', 1.4], ['7%', '56%', 1.4], ['20%', '47%', 2], ['82%', '44%', 1.4], ['94%', '15%', 1.4], ['89%', '57%', 2], ['97%', '38%', 1.4], ['80%', '71%', 1.4], ['93%', '83%', 1.4], ['30%', '7%', 1.4], ['62%', '5%', 2]] as const;

const stars = (all: typeof PHONE_STARS | typeof WIDE_STARS) => all.map(([x, y, r]) => <circle key={x} cx={x} cy={y} r={r} fill="var(--colors-ws-star)" />);

/** What stands behind a page away from the home: the sky, then the sun or the moon, the stars, and one bough that nothing on the page moves or hides. */
export function PageSky({ wideContent }: { readonly wideContent: boolean }) {
  const prefixId = `${useId().replace(/:/g, '')}-`;
  const now = new Date();
  return (
    <div className={skyFrame} aria-hidden="true">
      <div className={cx(ground, followsSky)} />
      <div className={cx(phone, farAway)}>
        <svg className={cx(field, nightOnly)}>{stars(PHONE_STARS)}</svg>
        <SkyBody now={now} className={phoneBody} />
      </div>
      <div className={cx(wide, drifts)}>
        <svg className={cx(field, nightOnly)}>{stars(WIDE_STARS)}</svg>
        <SkyBody now={now} className={wideContent ? cx(besideWideColumn, farAway) : besideColumn} />
      </div>
      <div className={cx(corner, drifts)}><Bough prefixId={prefixId} /></div>
    </div>
  );
}
