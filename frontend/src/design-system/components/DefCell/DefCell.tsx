import { useMemo, type Ref } from 'react';
import { css, cx } from 'styled-system/css';
import { BLOSSOM } from '../../look/blossom';
import { CLUE_CELL_PX, CLUE_LINE_HEIGHT, layoutClue } from './clueLayout';

const cell = css({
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
const SHADE = 'calc(var(--paper-side) * 2px) 2px 0 token(colors.ws.cellShade)';
// The line of a letter cell, so that every cell of the grid has the same shape; the clue in hand lies over it with its own.
const LINE = { content: '""', position: 'absolute', inset: 0, borderRadius: 'inherit', boxShadow: 'inset 0 0 0 2px token(colors.ws.cellEdge)', pointerEvents: 'none', zIndex: 1 } as const;
const sheet = css({ boxShadow: SHADE, _before: LINE });
const part = css({ position: 'relative', flex: '1 1 0', minHeight: 0, display: 'grid', placeItems: 'center', _strongContrast: { boxShadow: 'inset 0 0 0 1.5px token(colors.ws.cellEdge)', _first: { borderTopRadius: 'inherit' }, _last: { borderBottomRadius: 'inherit' } } });
const divided = css({ borderTop: '1px solid token(colors.ws.clueLine)', '@media (forced-colors: active)': { borderTopColor: 'Canvas' } });
const waiting = css({ bg: 'ws.clueSurface', color: 'ws.clueText', '@media (forced-colors: active)': { forcedColorAdjust: 'none', bg: 'CanvasText', color: 'Canvas' } });
const found = css({ bg: 'ws.clueSurfaceDone', color: 'ws.clueInkDone', '@media (forced-colors: active)': { outline: '1px solid CanvasText', outlineOffset: '-1px' } });
// The folded corner of an author: small, or it would run under the first letter of a full line.
const authorWaiting = css({ bgColor: 'ws.authorClue', bgImage: 'linear-gradient(135deg, token(colors.ws.authorClueDone) 50%, transparent 51%)', bgRepeat: 'no-repeat', bgSize: '14cqw 14cqw', color: 'ws.clueText', '@media (forced-colors: active)': { forcedColorAdjust: 'none', bgColor: 'CanvasText', bgImage: 'linear-gradient(135deg, Canvas 50%, transparent 51%)', color: 'Canvas' } });
const authorFound = css({ bgColor: 'ws.authorClueDone', bgImage: 'linear-gradient(135deg, token(colors.ws.authorClue) 50%, transparent 51%)', bgRepeat: 'no-repeat', bgSize: '14cqw 14cqw', color: 'ws.authorInk', '@media (forced-colors: active)': { bgImage: 'linear-gradient(135deg, CanvasText 50%, transparent 51%)', outline: '1px solid CanvasText', outlineOffset: '-1px' } });
// Its line stops where the words start.
const current = css({ '&&': { zIndex: 2, bg: 'ws.clueCurrent', color: 'ws.onClueCurrent', boxShadow: 'inset 0 0 0 2.5px token(colors.ws.cellAction)', _first: { borderTopRadius: 'inherit' }, _last: { borderBottomRadius: 'inherit' }, _strongContrast: { boxShadow: 'inset 0 0 0 3px token(colors.ws.cellAction)' }, '@media (forced-colors: active)': { forcedColorAdjust: 'none', bg: 'Highlight', color: 'HighlightText' } } });
// The cursor, when the arrow keys stop here, mostly in the gap around the cell; rose is too close to the greens there, so a pale line inside shows it.
const cursor = css({ zIndex: 1, outline: '3px solid token(colors.ws.cellAction)', outlineOffset: '-0.5px', _after: { content: '""', position: 'absolute', inset: 0, borderRadius: 'inherit', border: '1.5px solid token(colors.ws.cell)', pointerEvents: 'none' }, _strongContrast: { outlineWidth: '5px' }, '@media (forced-colors: active)': { outlineColor: 'Highlight' } });

// A found clue gives way to a flower lying on the board; a mouse over it reads the clue again.
const blooming = css({ '& > div': { opacity: 0 }, '@media (hover: hover)': { '&:hover': { boxShadow: SHADE, _before: LINE }, '&:hover > div': { opacity: 1 }, '&:hover > svg': { opacity: 0 } } });
const blossom = css({ position: 'absolute', inset: 0, width: '100%', height: '100%', pointerEvents: 'none' });
const petals = css({ fill: '#FFC4D0' });
const folds = css({ fill: '#F7A6B9' });
const authorPetals = css({ fill: 'ws.authorClueDone' });
const authorFolds = css({ fill: '#BBA6E2' });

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

// By size of the clue: in a cell where it would be under 8 px, pale lines take the place of its letters.
const LINES_UNDER: Record<number, string> = {
  13: css({ '@container (max-width: 34px)': { '& > :first-child': { display: 'none' }, '& > :last-child': { display: 'grid' } } }),
  11.5: css({ '@container (max-width: 38px)': { '& > :first-child': { display: 'none' }, '& > :last-child': { display: 'grid' } } }),
  11: css({ '@container (max-width: 40px)': { '& > :first-child': { display: 'none' }, '& > :last-child': { display: 'grid' } } }),
  10: css({ '@container (max-width: 44px)': { '& > :first-child': { display: 'none' }, '& > :last-child': { display: 'grid' } } }),
};
const SMALLEST = css({ '@container (max-width: 50px)': { '& > :first-child': { display: 'none' }, '& > :last-child': { display: 'grid' } } });
const sketch = css({ display: 'grid', placeItems: 'center', width: '100%' });
const strokes = css({ display: 'none', justifyItems: 'center', gap: '6.5cqw', width: '100%', '& > i': { height: '5.5cqw', borderRadius: '3cqw', bg: 'currentColor', opacity: 0.6 } });
const STROKES = ['64cqw', '46cqw', '56cqw'];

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
  /** Once found, a flower takes the place of the clue until it is in hand again. */
  readonly blooms?: boolean;
  /** Turns the flower, so that two of them never look printed. */
  readonly angle?: number;
  readonly flowerRef?: Ref<SVGSVGElement>;
  /** In a picture of a grid: lines stand for a clue too small to be read. */
  readonly inPicture?: boolean;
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

function Sketch({ text, box }: { readonly text: string; readonly box: 'whole' | 'half' }) {
  const { size, lines } = useMemo(() => layoutClue(text, box), [text, box]);
  return (
    <span className={cx(sketch, LINES_UNDER[size] ?? SMALLEST)}>
      <Drawing text={text} box={box} />
      <span className={strokes}>{STROKES.slice(0, box === 'half' ? 2 : Math.max(2, lines.length)).map((width) => <i key={width} style={{ width }} />)}</span>
    </span>
  );
}

function Blossom({ byAuthor, angle, ref }: { readonly byAuthor: boolean; readonly angle: number; readonly ref?: Ref<SVGSVGElement> }) {
  return (
    <svg ref={ref} viewBox="-12.5 -12.5 25 25" aria-hidden="true" data-blossom="" className={blossom}>
      <g transform={`rotate(${angle})`}>
        <path className={byAuthor ? authorPetals : petals} d={BLOSSOM.outline} />
        <path className={byAuthor ? authorFolds : folds} d={BLOSSOM.folds} />
        <path fill="#FFC233" d={BLOSSOM.heart} />
        <path stroke="#8E1D45" strokeWidth="0.8" strokeLinecap="round" d={BLOSSOM.stamens} />
      </g>
    </svg>
  );
}

export function DefCell({ clues, compoundClues, authorClues, activeClue, inHand = false, validated = false, blooms = false, angle = 0, flowerRef, inPicture = false, onClick }: DefCellProps) {
  const shared = clues.length > 1;
  const inFlower = validated && blooms && activeClue === undefined && !inHand;
  const Clue = inPicture ? Sketch : Drawing;
  return (
    <div
      data-defcell={shared ? 'split' : 'single'}
      data-in-hand={inHand || undefined}
      className={cx(cell, inHand && cursor, inFlower ? blooming : sheet)}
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
            <Clue text={text} box={shared ? 'half' : 'whole'} />
          </div>
        );
      })}
      {inFlower ? <Blossom byAuthor={authorClues?.includes(true) ?? false} angle={angle} ref={flowerRef} /> : null}
    </div>
  );
}
