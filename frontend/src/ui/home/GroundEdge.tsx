import { css } from 'styled-system/css';
import { litEdge } from '@/design-system';
import { WAVE } from '@/ui/page/SkySheet';

// Wider than its section, up to both edges of the page, and down to the end of the ground, which cuts it. The next one lies over it.
const band = css({ position: 'absolute', zIndex: -1, top: 'var(--edge-top, -14px)', height: '200vh', left: 'calc(50% - 50cqw)', width: '100cqw', lg: { left: '-100cqw', width: '200cqw' }, pointerEvents: 'none', color: 'var(--band, token(colors.ws.groundMid))', '& > svg': { position: 'absolute', top: 0, left: 0, width: '100%', height: '12px' }, _after: { content: '""', position: 'absolute', inset: '11px 0 0', bg: 'currentColor' } });

/** The sheet of ground a section lies on; it belongs to the section and moves with it. */
export function GroundEdge() {
  return (
    <div className={band} data-band="" aria-hidden="true">
      <svg viewBox="0 0 400 12" preserveAspectRatio="none">
        <path d={`${WAVE}V12H0z`} fill="currentColor" />
        <path d={WAVE} fill="none" vectorEffect="non-scaling-stroke" strokeWidth="1.1" style={{ stroke: litEdge('currentColor') }} />
      </svg>
    </div>
  );
}
