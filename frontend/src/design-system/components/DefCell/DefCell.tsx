import { useMemo } from 'react';
import { css, cx } from 'styled-system/css';
import { CLUE_CELL_PX, CLUE_LINE_HEIGHT, layoutClue } from './clueLayout';

const cell = css({
  position: 'relative',
  aspectRatio: '1',
  // Honour the grid track instead of growing to fit two stacked clues.
  minHeight: 0,
  borderRadius: '8px',
  overflow: 'hidden',
  display: 'flex',
  flexDirection: 'column',
  // Clue sizes are a share of the cell width.
  containerType: 'inline-size',
});
const part = css({ position: 'relative', flex: '1 1 0', minHeight: 0, display: 'grid', placeItems: 'center', _strongContrast: { boxShadow: 'inset 0 0 0 1.5px token(colors.ws.cellEdge)', _first: { borderTopRadius: 'inherit' }, _last: { borderBottomRadius: 'inherit' } } });
const divided = css({ borderTop: '1px solid rgba(255,255,255,0.3)', _strongContrast: { borderTopColor: 'ws.clueText' }, '@media (forced-colors: active)': { borderTopColor: 'Canvas' } });
const waiting = css({ bg: 'ws.clueSurface', color: 'ws.clueText', '@media (forced-colors: active)': { forcedColorAdjust: 'none', bg: 'CanvasText', color: 'Canvas' } });
const found = css({ bg: 'ws.clueSurfaceDone', color: 'ws.jadeInk', '@media (forced-colors: active)': { outline: '1px solid CanvasText', outlineOffset: '-1px' } });
const authorWaiting = css({ bg: 'ws.authorClue', color: 'ws.clueText', '@media (forced-colors: active)': { forcedColorAdjust: 'none', bg: 'CanvasText', color: 'Canvas' } });
const authorFound = css({ bg: 'ws.authorClueDone', color: 'ws.authorInk', '@media (forced-colors: active)': { outline: '1px solid CanvasText', outlineOffset: '-1px' } });
const current = css({ bg: 'ws.action', color: 'ws.onAction', '@media (forced-colors: active)': { forcedColorAdjust: 'none', bg: 'Highlight', color: 'HighlightText' } });
// The cursor, when the arrow keys stop here: as solid as on a letter, but mostly in the gap around the cell, for the clue fills it to the edge.
const cursor = css({
  zIndex: 1,
  outline: '3px solid token(colors.ws.action)',
  outlineOffset: '-0.5px',
  _after: { content: '""', position: 'absolute', inset: 0, borderRadius: 'inherit', border: '1.5px solid token(colors.ws.action)', pointerEvents: 'none' },
  '@media (forced-colors: active)': { outlineColor: 'Highlight' },
});

// The whole clue for screen readers and touch exploration, as large as the part it names.
const spoken = css({ position: 'absolute', inset: 0, overflow: 'hidden', opacity: 0, fontSize: '10px' });
// Drawn from an attribute, so that a word cut in two is never read as two words.
const drawn = css({
  fontFamily: 'wsClue',
  fontWeight: 'medium',
  // Without it some browsers round each letter to a whole pixel, and a line outgrows the widths it was laid out with.
  textRendering: 'geometricPrecision',
  textAlign: 'center',
  whiteSpace: 'pre',
  userSelect: 'none',
  _before: { content: 'attr(data-lines)' },
});

export interface DefCellProps {
  /** One clue, or two: the one going right comes first. */
  readonly clues: readonly string[];
  /** Per clue: its answer has a hyphen, which its accessible name then says. */
  readonly compoundClues?: readonly boolean[];
  /** Per clue: its word was chosen by the author of the grid. Say it in words too, beside the grid. */
  readonly authorClues?: readonly boolean[];
  /** Index of the clue being answered. */
  readonly activeClue?: number;
  /** The arrow keys stopped on this cell. */
  readonly inHand?: boolean;
  /** Every answer of this cell is found. */
  readonly validated?: boolean;
  /** Leaves the text out of the drawing, for a grid too small to read; the clue keeps its accessible name. */
  readonly textHidden?: boolean;
  /** Tap to focus this cell's word; a repeat tap on a cell with two clues goes to the other one (caller decides). */
  readonly onClick?: () => void;
}

function Drawing({ text, box }: { readonly text: string; readonly box: 'whole' | 'half' }) {
  const { size, lines } = useMemo(() => layoutClue(text, box), [text, box]);
  return (
    <span
      aria-hidden="true"
      className={drawn}
      data-lines={lines.join('\n')}
      style={{ fontSize: `${(size / CLUE_CELL_PX) * 100}cqw`, lineHeight: CLUE_LINE_HEIGHT }}
    />
  );
}

export function DefCell({ clues, compoundClues, authorClues, activeClue, inHand = false, validated = false, textHidden = false, onClick }: DefCellProps) {
  const shared = clues.length > 1;
  return (
    <div
      data-defcell={shared ? 'split' : 'single'}
      data-in-hand={inHand || undefined}
      className={cx(cell, inHand && cursor)}
      onClick={onClick}
      onMouseDown={onClick && ((e) => e.preventDefault())}
    >
      {clues.map((text, i) => {
        const compound = compoundClues?.[i] ?? false;
        const [toFind, done] = authorClues?.[i] ? [authorWaiting, authorFound] : [waiting, found];
        return (
          <div
            key={i}
            data-current={i === activeClue || undefined}
            className={cx(part, i > 0 && !textHidden && divided, i === activeClue ? current : validated ? done : toFind)}
            {...(compound && { role: 'group', 'aria-label': `${text}, mot composé, trait d’union` })}
          >
            <span className={spoken} aria-hidden={compound || undefined}>{text}</span>
            {textHidden ? null : <Drawing text={text} box={shared ? 'half' : 'whole'} />}
          </div>
        );
      })}
    </div>
  );
}
