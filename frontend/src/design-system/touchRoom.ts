import { css } from 'styled-system/css';

/**
 * Room that answers a finger around what is drawn, corners included: half the way to a neighbour, on every side of what is small.
 * Neighbours closer than 8 px say so on what holds them: `--beside` across, `--under` down.
 */
export const touchRoom = css({
  position: 'relative', isolation: 'isolate', touchAction: 'manipulation',
  '@media (pointer: coarse)': {
    _before: { content: '""', position: 'absolute', zIndex: -1, '--room-inline': 'calc(var(--beside, 8px) / -2)', '--room-block': 'max(var(--under, 8px) / -2, min(0px, (100% - 52px) / 2))', insetInline: 'var(--room-inline)', insetBlock: 'var(--room-block)' },
  },
});
