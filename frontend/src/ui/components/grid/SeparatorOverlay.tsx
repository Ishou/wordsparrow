import { memo } from 'react';
import { css, cx } from 'styled-system/css';
import type { Clue } from './useGridNavigation';
import { useBoardGeometry } from './useBoardGeometry';

const slot = css({
  position: 'absolute',
  display: 'flex',
  alignItems: 'center',
  justifyContent: 'center',
  pointerEvents: 'none',
  overflow: 'visible',
  // Above boardGrid's zIndex 1 so overflow into adjacent cells isn't occluded.
  zIndex: 6,
});

/** The hyphen of a compound word, in the grid and in the panel: its outline sets it off any colour of cell. */
export const hyphenLook = css({ borderRadius: '999px', bg: 'secondary.700', boxShadow: '0 0 0 var(--outline, 1px) token(colors.ws.surface)', pointerEvents: 'none', _dark: { bg: 'secondary.300', '@media (forced-colors: active)': { bg: 'CanvasText' } }, '@media (forced-colors: active)': { bg: 'CanvasText' } });
// The slot is only as wide as the gap on one axis; without this the flex item shrinks to it.
const chip = cx(hyphenLook, css({ '--outline': '2px', flexShrink: 0 }));

// Always a horizontal hyphen bar, regardless of the word's axis.
const CHIP_LONG = 16;
const CHIP_THICK = 5;

// Visual-only: the "mot composé" a11y cue lives on the clue's DefCell accessible name, not here.
export const SeparatorOverlay = memo(function SeparatorOverlay({ clues }: { clues: readonly Clue[] }) {
  const { cell, gap, stride } = useBoardGeometry();
  const marks = clues.flatMap((c) =>
    (c.clue.separators ?? []).flatMap((offset) => {
      const prev = c.cells[offset - 1];
      if (!prev) return [];
      const { row, col } = prev.position;
      const horizontal = c.direction === 'across';
      const left = horizontal ? col * stride + cell : col * stride;
      const top = horizontal ? row * stride : row * stride + cell;
      const width = horizontal ? gap : cell;
      const height = horizontal ? cell : gap;
      return [
        <span
          key={`${row},${col},${c.direction}`}
          data-testid="sep-mark"
          aria-hidden="true"
          className={slot}
          style={{ left: `${left}px`, top: `${top}px`, width: `${width}px`, height: `${height}px` }}
        >
          <span className={chip} style={{ width: `${CHIP_LONG}px`, height: `${CHIP_THICK}px` }} />
        </span>,
      ];
    }),
  );
  return <>{marks}</>;
});
