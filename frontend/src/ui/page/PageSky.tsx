import { useId } from 'react';
import { css, cx } from 'styled-system/css';
import { Defs } from '@/ui/home/HomeGreetingArt';
import { drifts, farAway, followsSky } from '@/ui/home/homeStyles';
import { nightOnly, SkyBody } from '@/ui/home/SkyBody';

const ground = css({
  position: 'absolute', insetInline: 0, top: 0, height: 'calc(100% + 360px)', pointerEvents: 'none',
  bgImage: 'linear-gradient(token(colors.ws.skyTop), token(colors.ws.skyMid) 90px, token(colors.ws.pageTop) 200px, token(colors.ws.pageBottom))',
});
const phone = css({ position: 'absolute', insetInline: 0, top: 0, height: '120px', pointerEvents: 'none', lg: { display: 'none' } });
const phoneBody = css({ position: 'absolute', top: 'calc(env(safe-area-inset-top) + 1px)', right: 'max(3px, calc(50% - 297px))', width: '98px', height: '98px' });
const wide = css({ position: 'absolute', inset: 0, pointerEvents: 'none', display: 'none', lg: { display: 'block' } });
const besideColumn = css({ position: 'absolute', top: '96px', left: 'calc(50% + 336px)', width: '150px', height: '150px' });
const besideWideColumn = css({ position: 'absolute', top: '24px', right: 'max(12px, calc(50% - 716px))', width: '140px', height: '140px' });
const field = css({ position: 'absolute', inset: 0, width: '100%', height: '100%' });
// Room for it only beside the narrow column.
const bough = css({ position: 'absolute', left: 0, bottom: '9%', width: 'calc(50% - 340px)', maxWidth: '300px', aspectRatio: '300 / 150', '@media (max-width: 1099px)': { display: 'none' } });

const PHONE_STARS = [['38%', 14, 1.4], ['59%', 9, 2], ['67%', 30, 1.4], ['73%', 64, 2], ['49%', 71, 1.4], ['95%', 24, 1.4], ['4%', 90, 1.4]] as const;
const WIDE_STARS = [['4%', '19%', 2], ['11%', '34%', 1.4], ['17%', '12%', 1.4], ['7%', '56%', 1.4], ['20%', '47%', 2], ['82%', '44%', 1.4], ['94%', '15%', 1.4], ['89%', '57%', 2], ['97%', '38%', 1.4], ['80%', '71%', 1.4], ['93%', '83%', 1.4], ['30%', '7%', 1.4], ['62%', '5%', 2]] as const;

const stars = (all: typeof PHONE_STARS | typeof WIDE_STARS) => all.map(([x, y, r]) => <circle key={x} cx={x} cy={y} r={r} fill="#E9E2BD" />);

/** What stands behind a page away from the home: the sky, then the sun or the moon, the stars, and a bough where there is room. */
export function PageSky({ wideContent }: { readonly wideContent: boolean }) {
  const prefixId = `${useId().replace(/:/g, '')}-`;
  const now = new Date();
  return (
    <div aria-hidden="true">
      <div className={cx(ground, followsSky)} />
      <div className={cx(phone, farAway)}>
        <svg className={cx(field, nightOnly)}>{stars(PHONE_STARS)}</svg>
        <SkyBody now={now} className={phoneBody} />
      </div>
      <div className={cx(wide, drifts)}>
        <svg className={cx(field, nightOnly)}>{stars(WIDE_STARS)}</svg>
        <SkyBody now={now} className={wideContent ? cx(besideWideColumn, farAway) : besideColumn} />
        {wideContent ? null : (
          <svg className={bough} viewBox="0 0 300 150">
            <Defs p={prefixId} />
            <path fill="#5A3C2C" d="M-4 96 C40 92 84 84 126 68 C164 54 204 48 262 42 C206 54 168 62 132 77 C88 95 42 107 -4 113 Z" />
            <path fill="#5A3C2C" d="M112 72 C130 54 148 42 176 24 C156 44 140 58 126 74 Z" />
            <use href={`#${prefixId}leaf`} x="130" y="35" width="22" height="22" transform="rotate(-24 141 46)" />
            <use href={`#${prefixId}bl`} x="150" y="0" width="50" height="50" />
            <use href={`#${prefixId}bl`} x="58" y="52" width="58" height="58" />
            <use href={`#${prefixId}leaf`} x="192" y="35" width="20" height="20" />
            <use href={`#${prefixId}bud`} x="246" y="26" width="30" height="30" />
            <use href={`#${prefixId}bud`} x="18" y="72" width="26" height="26" />
          </svg>
        )}
      </div>
    </div>
  );
}
