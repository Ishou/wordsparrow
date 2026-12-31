import { css, cx } from 'styled-system/css';
import { nightOnly, notAtNight, SkyBody } from '@/ui/home/SkyBody';
import { PaperBranch } from '@/ui/paper-look/PaperBranch';
import type { DayStatus } from '@/ui/home/homeModel';
import { BirdShapes } from './Bird';

// Cuts the sky at the edge of the page: as overflow of the page itself, focus could scroll it and take the way back out of sight.
const frame = css({ position: 'absolute', inset: 0, overflow: 'hidden', pointerEvents: 'none', '--safe': 'env(safe-area-inset-top, 0px)' });
// In the right margin that the titles leave free, the sun low enough for the hills of the page to half hide it.
const body = css({ position: 'absolute', top: 'calc(var(--safe) + 60px)', right: '69px', width: '60px', height: '60px' });
const branch = css({ position: 'absolute', top: 'calc(var(--safe) - 104px)', right: 0, width: '285px', height: '219px', overflow: 'visible' });
const sun = css({ lg: { top: '28px', right: 'calc(50% - 250px)', width: '80px', height: '80px' } });

// Always the same: only the home says what the player did with each day.
const FLOWERS: ReadonlyArray<DayStatus> = ['none', 'solved', 'none', 'none', 'none', 'none', 'solved'];

/** What stands behind a page away from the home: the sky, the sun or the moon, and one branch with the bird, which nothing on the page moves. */
export function PageSky() {
  return (
    <div className={frame} aria-hidden="true">
      <SkyBody className={cx(body, sun)} />
      <svg data-branch="" className={branch} viewBox="0 0 390 300">
        <PaperBranch scene="phone" week={FLOWERS} />
        <g transform="translate(329 240) scale(1.32) translate(0 -16)">
          <g className={notAtNight}><BirdShapes mirrored /></g>
          <g className={nightOnly}><BirdShapes mirrored pose="sleeping" /></g>
        </g>
      </svg>
    </div>
  );
}
