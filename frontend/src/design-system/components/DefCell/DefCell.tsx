import { useMemo } from 'react';
import { css, cx } from 'styled-system/css';
import { CLUE_CELL_PX, CLUE_LINE_HEIGHT, layoutClue } from './clueLayout';

const cell = css({
  boxShadow: 'calc(var(--paper-side) * 2px) 2px 0 token(colors.ws.cellShade)',
  position: 'relative',
  aspectRatio: '1',
  // Honour the grid track instead of growing to fit two stacked clues.
  minHeight: 0,
  borderRadius: 'wsCell',
  overflow: 'hidden',
  display: 'flex',
  flexDirection: 'column',
  // Clue sizes are a share of the cell width.
  containerType: 'inline-size',
});
const part = css({ position: 'relative', flex: '1 1 0', minHeight: 0, display: 'grid', placeItems: 'center', _strongContrast: { boxShadow: 'inset 0 0 0 1.5px token(colors.ws.cellEdge)', _first: { borderTopRadius: 'inherit' }, _last: { borderBottomRadius: 'inherit' } } });
const divided = css({ borderTop: '1px solid token(colors.ws.clueLine)', '@media (forced-colors: active)': { borderTopColor: 'Canvas' } });
const waiting = css({ bg: 'ws.clueSurface', boxShadow: 'inset calc(var(--paper-side) * 1px) 1px 0 token(colors.ws.clueSheetEdge)', color: 'ws.clueText', '@media (forced-colors: active)': { forcedColorAdjust: 'none', bg: 'CanvasText', color: 'Canvas' } });
const found = css({ bg: 'ws.clueSurfaceDone', color: 'ws.clueInkDone', '@media (forced-colors: active)': { outline: '1px solid CanvasText', outlineOffset: '-1px' } });
// The folded corner of an author: small, or it would run under the first letter of a full line.
const authorWaiting = css({ bgColor: 'ws.authorClue', bgImage: 'linear-gradient(135deg, token(colors.ws.authorClueDone) 50%, transparent 51%)', bgRepeat: 'no-repeat', bgSize: '14cqw 14cqw', color: 'ws.clueText', '@media (forced-colors: active)': { forcedColorAdjust: 'none', bgColor: 'CanvasText', bgImage: 'linear-gradient(135deg, Canvas 50%, transparent 51%)', color: 'Canvas' } });
const authorFound = css({ bgColor: 'ws.authorClueDone', bgImage: 'linear-gradient(135deg, token(colors.ws.authorClue) 50%, transparent 51%)', bgRepeat: 'no-repeat', bgSize: '14cqw 14cqw', color: 'ws.authorInk', '@media (forced-colors: active)': { bgImage: 'linear-gradient(135deg, CanvasText 50%, transparent 51%)', outline: '1px solid CanvasText', outlineOffset: '-1px' } });
// Its line stops where the words start.
const current = css({ '&&': { bg: 'ws.clueCurrent', color: 'ws.onClueCurrent', boxShadow: 'inset 0 0 0 2.5px token(colors.ws.cellAction)', _first: { borderTopRadius: 'inherit' }, _last: { borderBottomRadius: 'inherit' }, _strongContrast: { boxShadow: 'inset 0 0 0 3px token(colors.ws.cellAction)' }, '@media (forced-colors: active)': { forcedColorAdjust: 'none', bg: 'Highlight', color: 'HighlightText' } } });
// The cursor, when the arrow keys stop here, mostly in the gap around the cell; rose is too close to the greens there, so a pale line inside shows it.
const cursor = css({ zIndex: 1, outline: '3px solid token(colors.ws.cellAction)', outlineOffset: '-0.5px', _after: { content: '""', position: 'absolute', inset: 0, borderRadius: 'inherit', border: '1.5px solid token(colors.ws.cell)', pointerEvents: 'none' }, _strongContrast: { outlineWidth: '5px' }, '@media (forced-colors: active)': { outlineColor: 'Highlight' } });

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

export function DefCell({ clues, compoundClues, authorClues, activeClue, inHand = false, validated = false, onClick }: DefCellProps) {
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
            className={cx(part, i > 0 && divided, i === activeClue ? current : validated ? done : toFind)}
            {...(compound && { role: 'group', 'aria-label': `${text}, mot composé, trait d’union` })}
          >
            <span className={spoken} aria-hidden={compound || undefined}>{text}</span>
            <Drawing text={text} box={shared ? 'half' : 'whole'} />
          </div>
        );
      })}
    </div>
  );
}
