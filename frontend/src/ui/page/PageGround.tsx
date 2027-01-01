import { css, cx } from 'styled-system/css';
import { litEdge } from '@/design-system';
import { LivingGarden } from '@/ui/paper-look/LivingGarden';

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
  return <div className={foot} aria-hidden="true"><LivingGarden view="phone" className={phoneGarden} /><LivingGarden view="wide" className={wideGarden} /></div>;
}

// What is left of the screen under the words; it grows and shrinks with them, and draws nothing itself.
const rest = css({ position: 'relative', visibility: 'hidden', flex: '1 1 0', minHeight: 0, containerType: 'size', pointerEvents: 'none', lg: { display: 'none' } });
// Whole or not at all: the wider the phone, the taller the drawing.
const inRest = css({ display: 'none' });
const shown = { '@container (min-height: 200px) or ((min-height: 165px) and (max-width: 400px))': { display: 'block', visibility: 'visible', position: 'absolute', insetInline: 0, bottom: 0 } } as const;
const fromHeight = { any: css(shown), '45em': css({ '@media (min-height: 45em)': shown }), '50em': css({ '@media (min-height: 50em)': shown }) };

export type GardenFrom = keyof typeof fromHeight;

/** The same garden on a phone, at the bottom of the screen, under a page known to be short before its content is there. `from`: see `SkyPage`. */
export function GroundFoot({ from }: { readonly from: GardenFrom }) {
  return <div className={rest} data-foot="" aria-hidden="true"><div className={cx(inRest, fromHeight[from])}><LivingGarden view="phone" className={phoneGarden} /><LivingGarden view="wide" className={wideGarden} /></div></div>;
}
