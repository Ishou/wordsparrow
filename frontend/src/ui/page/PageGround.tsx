import { css, cx } from 'styled-system/css';
import { litEdge } from '@/design-system';
import { Garden } from '@/ui/paper-look/Garden';

const ground = css({ position: 'absolute', pointerEvents: 'none', bg: 'ws.ground' });
// Over the edge of the ground, so that the hills rise from it whatever the height of the title above.
const hills = css({ position: 'absolute', left: 0, bottom: 'calc(100% - 1px)', width: '100%', height: '32px' });
const FAR = 'M0 12C60 0 110 2 170 12S290 22 340 10S385 4 400 6';
const CREST = 'M0 38C50 30 90 34 150 39S270 44 320 36S380 33 400 36';

function Hill({ line, colour }: { readonly line: string; readonly colour: string }) {
  return (
    <>
      <path d={`${line}V44H0z`} style={{ fill: colour }} />
      <path d={line} fill="none" vectorEffect="non-scaling-stroke" strokeWidth="1.1" style={{ stroke: litEdge(colour) }} />
    </>
  );
}

/** The ground of a page and the hill behind it; it moves with the content that lies on it. */
export function PageGround({ className }: { readonly className?: string }) {
  return (
    <div className={cx(ground, className)} data-ground="" aria-hidden="true">
      <svg className={hills} viewBox="0 0 400 44" preserveAspectRatio="none">
        <Hill line={FAR} colour="var(--colors-ws-scene-hill-far)" />
        <Hill line={CREST} colour="var(--colors-ws-ground)" />
      </svg>
    </div>
  );
}

// Under the words, never behind them: only the far hills, on which words read, reach higher.
const foot = css({ position: 'relative', zIndex: -1, flex: '1 0 104px', minHeight: '104px', pointerEvents: 'none', containerType: 'inline-size', '@media (min-width: 480px)': { flexBasis: '150px' } });
const phoneGarden = css({ position: 'absolute', right: 0, bottom: 0, width: 'max(390px, 100%)', height: 'auto', '@media (min-width: 480px)': { display: 'none' } });
const wideGarden = css({ display: 'none', '@media (min-width: 480px)': { display: 'block', position: 'absolute', left: 'calc(50% - 690px)', bottom: 0, width: '1280px', height: '186px' }, lg: { left: 'calc(50% - 640px)' } });

/** The garden at the foot of a short page. */
export function PageFoot() {
  return <div className={foot} aria-hidden="true"><Garden view="phone" className={phoneGarden} /><Garden view="wide" className={wideGarden} /></div>;
}

// What is left of the screen under a short page, and nothing at all under a long one.
const rest = css({ position: 'relative', flex: '1 1 0', minHeight: 0, containerType: 'size', pointerEvents: 'none', lg: { display: 'none' } });
// It sinks where there is less room than its height, rather than rise behind the words above.
const inRest = css({ display: 'none', '@container (min-height: 110px)': { display: 'block', position: 'absolute', insetInline: 0, bottom: 'min(0px, 100cqh - 165px)' } });

/** The same garden on a phone, at the bottom of the screen, when the ground of a page is almost empty. */
export function GroundFoot() {
  return <div className={rest} data-foot="" aria-hidden="true"><div className={inRest}><Garden view="phone" className={phoneGarden} /><Garden view="wide" className={wideGarden} /></div></div>;
}
