import { useLayoutEffect, useRef } from 'react';
import { CaretRight, CaretDown, ArrowBendRightDown, ArrowBendDownRight } from '@phosphor-icons/react';
import { css, cx } from 'styled-system/css';
import { keepClueFitted } from './fitClues';

// Deep-sage surface; cream text clears WCAG AA (~5.3:1). Distinct from letter tiles.
const cell = css({
  position: 'relative',
  aspectRatio: '1',
  // Honour the grid track instead of growing to fit two stacked clues.
  minHeight: 0,
  borderRadius: '9px',
  bg: 'ws.clueSurface',
  color: 'ws.clueText',
  boxShadow: 'inset 0 1px 0 rgba(255,255,255,0.18), 0 4px 0 0 #425C4D, 0 5px 8px -3px rgba(33,75,64,0.22)',
  _dark: { boxShadow: 'inset 0 1px 0 rgba(255,255,255,0.1), 0 4px 0 0 #364F42, 0 5px 8px -3px rgba(0,0,0,0.4)' },
});
const cellActive = css({
  boxShadow: 'inset 0 1px 0 rgba(255,255,255,0.18), inset 0 0 0 1.5px token(colors.ws.sakura), 0 4px 0 0 token(colors.ws.sakuraDark), 0 5px 8px -3px rgba(212,93,131,0.26)',
});
// Solved-clue text applied inline at call sites: a class `color` loses Panda's atomic ordering race against the base cream.
const DONE_TEXT = 'var(--colors-ws-jade-ink)'; // jadeInk on clueSurfaceDone — ~4.8:1 light / ~6.7:1 dark; AA both themes
const cellValidated = css({
  bg: 'ws.clueSurfaceDone',
  boxShadow: 'inset 0 1px 0 rgba(255,255,255,0.3), 0 2px 0 0 #7E9C88, 0 3px 6px -3px rgba(33,75,64,0.16)',
  _dark: { boxShadow: 'inset 0 1px 0 rgba(255,255,255,0.08), 0 2px 0 0 #2C453A, 0 3px 6px -3px rgba(0,0,0,0.4)' },
});

const flushTop = css({ display: 'flex', alignItems: 'flex-start' });
const split = css({ display: 'flex', flexDirection: 'column' });
const halfBox = css({ position: 'relative', flexBasis: 0, minHeight: 0, overflow: 'hidden', display: 'flex', alignItems: 'flex-start' });
// fitClues sets --top-share when one clue needs more room than the other.
const topHalf = css({ flexGrow: 'var(--top-share, 0.5)' });
const bottomHalf = css({ flexGrow: 'calc(1 - var(--top-share, 0.5))' });
const divider = css({ height: '1px', bg: 'rgba(255,255,255,0.2)' });
const clue = css({ fontFamily: 'wsClue', fontSize: '14px', fontWeight: 'bold', lineHeight: '1.04', letterSpacing: '-0.01em', textWrap: 'balance' });

const tab = css({
  position: 'absolute',
  display: 'flex',
  alignItems: 'center',
  justifyContent: 'center',
  width: '1.15em',
  height: '1.15em',
  bg: 'ws.or',
  color: '#1B3F35',
  _dark: { color: 'ws.onJadeInk' },
  borderRadius: '5px',
  boxShadow: '0 1px 2px rgba(33,75,64,0.32)',
  zIndex: 5,
});
const tabCaret = css({ fontSize: '0.68em' });
const tabBend = css({ fontSize: '0.82em' });
const atRightMid = css({ right: '-0.5em', top: '50%', transform: 'translateY(-50%)' });
const atRightTop = css({ right: '-0.5em', top: 'calc(var(--top-share, 0.5) * 54%)', transform: 'translateY(-50%)' });
const atRightBot = css({ right: '-0.5em', top: 'calc(46% + var(--top-share, 0.5) * 54%)', transform: 'translateY(-50%)' });
const atBottom = css({ bottom: '-0.5em', left: '50%', transform: 'translateX(-50%)' });

export type DefArrow = 'right' | 'down' | 'right-down' | 'down-right';

export interface DefCellProps {
  readonly clues: readonly string[];
  // Per-clue arrows; `arrow` is the single-clue shorthand. Defaults: right / down.
  readonly arrow?: DefArrow;
  readonly arrows?: readonly DefArrow[];
  // Per-clue flag: this clue's answer is a hyphenated compound word. Folds a
  // "mot composé" indication into that clue's accessible name.
  readonly compoundClues?: readonly boolean[];
  readonly active?: boolean;
  // All of this cell's clue word(s) are solved → subtly lighter "done" surface.
  readonly validated?: boolean;
  // Tap to focus this cell's word; a repeat tap on a dual-def cell toggles to its other clue (caller decides).
  readonly onClick?: () => void;
}

// An answer exits right (right / right-down) or down; the tab sits on that edge, pointing where it begins.
const exitsRight = (a: DefArrow) => a === 'right' || a === 'right-down';

function useFitText(text: string) {
  const ref = useRef<HTMLSpanElement>(null);
  useLayoutEffect(() => (ref.current ? keepClueFitted(ref.current) : undefined), [text]);
  return ref;
}

// hideFromA11y avoids a double announcement: the enclosing group's aria-label already carries the text.
function Clue({ text, hideFromA11y }: { text: string; hideFromA11y?: boolean }) {
  return (
    <span ref={useFitText(text)} className={clue} aria-hidden={hideFromA11y || undefined}>
      {text}
    </span>
  );
}

function Tab({ arrow, place }: { arrow: DefArrow; place: string }) {
  return (
    <span className={cx(tab, place)}>
      {arrow === 'down' && <CaretDown aria-hidden="true" weight="bold" className={tabCaret} />}
      {arrow === 'right' && <CaretRight aria-hidden="true" weight="bold" className={tabCaret} />}
      {arrow === 'right-down' && <ArrowBendRightDown aria-hidden="true" weight="bold" className={tabBend} />}
      {arrow === 'down-right' && <ArrowBendDownRight aria-hidden="true" weight="bold" className={tabBend} />}
    </span>
  );
}

// Padding reserves room on the edges where this clue's tab(s) sit; a shared cell has none to spare elsewhere.
function pad(right: boolean, bottom: boolean, half?: 'top' | 'bottom'): string {
  const top = half === 'bottom' ? 2 : half === 'top' || bottom ? 3 : 5;
  const below = bottom ? 10 : half === 'top' ? 2 : 5;
  return `${top}px ${right ? 12 : 5}px ${below}px 6px`;
}

export function DefCell({ clues, arrow = 'right', arrows, compoundClues, active = false, validated = false, onClick }: DefCellProps) {
  // Explicit group accessible name so "mot composé" reads once, right after the clue text.
  const groupProps = (i: number) =>
    compoundClues?.[i]
      ? { role: 'group' as const, 'aria-label': `${clues[i]}, mot composé, trait d’union` }
      : {};
  const isSplit = clues.length >= 2;
  if (!isSplit) {
    const a = arrows?.[0] ?? arrow;
    const r = exitsRight(a);
    return (
      <div
        data-defcell="single"
        {...groupProps(0)}
        className={cx(cell, validated && cellValidated, active && cellActive, flushTop)}
        style={{ padding: pad(r, !r), color: validated ? DONE_TEXT : undefined }}
        onClick={onClick}
        onMouseDown={onClick && ((e) => e.preventDefault())}
      >
        <Clue text={clues[0]} hideFromA11y={compoundClues?.[0]} />
        <Tab arrow={a} place={r ? atRightMid : atBottom} />
      </div>
    );
  }
  const a0 = arrows?.[0] ?? 'right';
  const a1 = arrows?.[1] ?? 'down';
  // The bottom tab lives at the cell's bottom edge, so the lower half always clears it.
  return (
    <div
      data-defcell="split"
      className={cx(cell, validated && cellValidated, active && cellActive, split)}
      style={validated ? { color: DONE_TEXT } : undefined}
      onClick={onClick}
      onMouseDown={onClick && ((e) => e.preventDefault())}
    >
      <div className={cx(halfBox, topHalf)} {...groupProps(0)} style={{ padding: pad(exitsRight(a0), false, 'top') }}>
        <Clue text={clues[0]} hideFromA11y={compoundClues?.[0]} />
      </div>
      <div className={divider} />
      <div className={cx(halfBox, bottomHalf)} {...groupProps(1)} style={{ padding: pad(exitsRight(a1), true, 'bottom') }}>
        <Clue text={clues[1]} hideFromA11y={compoundClues?.[1]} />
      </div>
      <Tab arrow={a0} place={exitsRight(a0) ? atRightTop : atBottom} />
      <Tab arrow={a1} place={exitsRight(a1) ? atRightBot : atBottom} />
    </div>
  );
}
