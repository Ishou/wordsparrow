import { ArrowDown, ArrowRight, CaretLeft, CaretRight } from '@phosphor-icons/react';
import { useLayoutEffect, useRef } from 'react';
import { css, cx } from 'styled-system/css';
import type { OrderedClue } from '@/ui/components/grid/orderClues';
import { hyphenLook } from '@/ui/components/grid/SeparatorOverlay';
import { focusable, lineVeil, veil } from '@/ui/home/homeStyles';
import { t } from '@/ui/i18n';
import { useLargeText } from '@/ui/lib/display';
import { play } from '@/ui/lib/motion';
import { seatColorVars } from '@/ui/lib/playerColor';
import { useIsDesktop } from '@/ui/lib/useIsDesktop';
import { quiet } from '@/ui/page/pageStyles';

// The sizes of the card in large letters, by the room there is: a phone, a low one or one on its side, a tablet, a computer.
const sizes = css({
  _largeText: {
    // Fifteen letters side by side, on a phone.
    '--many': '4.2vw',
    '--card': '118px', '--clue': '25px', '--clue-line': '27px', '--clue-room': '54px', '--clue-long': '19px', '--clue-long-line': '18px', '--clue-longest': '16px', '--tile': '32px', '--tile-font': '20px',
    '@media (max-height: 699.98px) and (max-width: 899.98px), (max-height: 699.98px) and (max-width: 1023.98px) and (pointer: fine)': { '--card': '104px', '--clue': '22px', '--clue-line': '24px', '--clue-room': '48px', '--clue-long': '18px', '--clue-long-line': '17px', '--clue-longest': '15px', '--tile': '28px', '--tile-font': '18px' },
    '@media (max-height: 449.98px) and (max-width: 1023.98px), (max-height: 449.98px) and (pointer: coarse)': { '--card': '88px', '--clue': '20px', '--clue-line': '21px', '--clue-room': '42px', '--clue-long': '18px', '--clue-long-line': '18px', '--clue-longest': '14px', '--tile': '26px', '--tile-font': '17px' },
    '@media (min-width: 600px) and (min-height: 600px) and (pointer: coarse)': { '--card': '150px', '--clue': '38px', '--clue-line': '40px', '--clue-room': '80px', '--clue-long': '27px', '--clue-long-line': '26px', '--clue-longest': '25px', '--tile': '44px', '--tile-font': '29px' },
    // Beside the grid, whose height it does not change: the arrows go under the words.
    _lyingTablet: { '--card': 'auto', '--many': 'var(--many-narrow, 18px)', '--clue': 'var(--clue-narrow, 34px)', '--clue-line': 'var(--clue-narrow-line, 37px)', '--clue-room': '150px', '--clue-long': '27px', '--clue-long-line': '29px', '--clue-longest': '25px', '--tile-font': 'var(--tile-narrow, 26px)', '@media (max-height: 599.98px)': { '--clue': '25px', '--clue-line': '28px', '--clue-room': '84px', '--clue-long': '19px', '--clue-long-line': '21px', '--clue-longest': '17px', '--tile': '30px', '--tile-font': '20px' } },
    '@media (min-width: 1024px) and (pointer: fine)': { '--clue': '36px', '--clue-room': '104px', '--clue-long': '28px', '--tile': '44px', '--tile-font': '28px', '--words': '20px', '--words-line': '25px' },
    '@media (min-width: 1280px) and (pointer: fine)': { '--clue': '44px' },
  },
  // The column over the left half of the keys, narrower than the one beside them.
  _thumbKeys: { _lyingTablet: { '--card': 'auto', '--clue-beside': '57px', '--clue-narrow': '28px', '--clue-narrow-line': '33px', '--tile-narrow': '20px', '--many-narrow': '15px' } },
});
const card = css({ position: 'relative', display: 'flex', alignItems: 'center', gap: '8px', height: 'var(--card, 84px)', padding: '0 10px', borderRadius: 'wsPlaySheet', bg: 'ws.surface', color: 'ws.text', fontFamily: 'wsUi', boxShadow: 'wsClue', '@media (max-width: 359px)': { '--beside': '4px', gap: '4px', paddingInline: '4px' }, _lying: { height: 'var(--card, 76px)' }, _largeText: { _lyingTablet: { flexWrap: 'wrap', justifyContent: 'space-between', gap: '14px 8px', padding: '18px 14px 14px' } }, _thumbKeys: { _lyingTablet: { flexWrap: 'wrap', justifyContent: 'space-between', gap: '14px 8px', padding: '18px 14px 14px' } } });
const wideCard = css({ '&&': { display: 'block', height: 'auto', padding: '22px 20px 20px', borderRadius: 'wsPlaySheet', boxShadow: 'wsSidePanel' } });
// Room for a clue of two lines, so going from one to the next never moves what is around it.
const words = css({ _thumbKeys: { _lyingTablet: { order: -1, flex: 'none', width: '100%', gap: '14px' } }, _largeText: { _lyingTablet: { order: -1, flex: 'none', width: '100%', gap: '14px' } }, flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', gap: '5px' });
const text = css({ display: 'flex', alignItems: 'center', justifyContent: 'center', height: 'var(--clue-room, var(--clue-beside, 38px))', margin: 0, overflowWrap: 'anywhere', textAlign: 'center', textWrap: 'balance', fontFamily: 'wsClueAlone', fontSize: 'var(--clue, 18px)', fontWeight: 'semibold', lineHeight: 'var(--clue-line, 19px)' });
const longText = css({ '&&': { fontSize: 'var(--clue-long, 14px)', lineHeight: 'var(--clue-long-line, 14px)' } });
// Three lines of it where the clue is larger; at the usual size the long one already holds.
const longestText = css({ '&&': { fontSize: 'var(--clue-longest, 14px)', lineHeight: 'var(--clue-long-line, 14px)' } });
const wideText = css({ display: 'flex', alignItems: 'center', minHeight: 'var(--clue-room, 62px)', margin: '4px 0 16px -0.04em', overflowWrap: 'anywhere', fontFamily: 'wsClueAlone', fontSize: 'var(--clue, 28px)', fontWeight: 'semibold', lineHeight: '1.1' });
const longWideText = css({ '&&': { fontSize: 'var(--clue-long, 20px)' } });
const detail = css({ margin: 0, display: 'flex', alignItems: 'center', gap: '4px', fontSize: '13px', fontWeight: 'bold', lineHeight: '17px', color: 'ws.textMuted', '@media (min-width: 1024px) and (pointer: fine)': { fontSize: 'var(--words, 14px)', lineHeight: 'var(--words-line, 17px)' } });
const step = css({ display: 'flex', alignItems: 'center', justifyContent: 'center', flex: 'none', width: '44px', height: '44px', padding: 0, border: { base: 0, _strongContrast: '2px solid token(colors.ws.controlLine)' }, borderRadius: 'wsPlayButton', boxShadow: 'wsOnCard', cursor: 'pointer', _disabled: { opacity: 0.4, cursor: 'not-allowed' } });
const wideStep = css({ '&&': { flex: 1, gap: '6px', height: '46px', fontSize: 'var(--words, 15px)', fontWeight: 'black' } });
const steps = css({ display: 'flex', gap: '10px', marginTop: '18px' });
const tiles = css({ '--beside': '2px', '--under': '18px', '--apart': '2px', display: 'flex', justifyContent: 'center', gap: 'var(--apart)', '@media (min-width: 1024px) and (pointer: fine)': { justifyContent: 'flex-start', '--apart': '4px' } });
const manyTiles = css({ '&&': { '--apart': '1px', '--hyphen': '0.4em', '--beside': '1px', '--many-font': 'clamp(10px, var(--many, 3.3vw), var(--tile-font, 15px))' } });
const tile = css({ display: 'flex', alignItems: 'center', justifyContent: 'center', flex: '1 1 0', minWidth: 0, maxWidth: 'var(--tile, 26px)', height: 'var(--tile, 26px)', padding: 0, border: { base: 0, _strongContrast: '2px solid token(colors.ws.controlLine)' }, borderRadius: 'wsLetterSmall', fontFamily: 'wsDisplay', fontSize: 'var(--many-font, var(--tile-font, 15px))', fontWeight: 'semibold', cursor: 'pointer', '@media (min-width: 1024px) and (pointer: fine)': { maxWidth: 'var(--tile, 29px)', height: 'var(--tile, 33px)', borderRadius: 'wsLetter', fontSize: 'var(--tile-font, 17px)', fontWeight: 'medium' }, _disabled: { cursor: 'default' } });
// The hyphen of the grid, astride two letters: taking no room, it never makes a long word overflow.
const hyphen = cx(hyphenLook, css({ position: 'absolute', zIndex: 1, top: '50%', left: 'calc(var(--apart) / -2)', width: 'var(--hyphen, 0.55em)', height: 'max(3px, 0.2em)', transform: 'translate(-50%, -50%)', _strongContrast: { marginLeft: '-2px' } }));
// The same colours as the cells they stand for; exclusive, since two classes for one property race.
const tileLine = css({ boxShadow: 'inset 0 0 0 1.5px var(--tile-line)', _strongContrast: { boxShadow: 'none' }, '&[data-current]': { outline: '2.5px solid token(colors.ws.cellAction)', outlineOffset: '-2.5px' } });
const written = cx(tileLine, css({ '--tile-line': 'token(colors.ws.controlLine)', bg: 'ws.surfaceSoft', color: 'ws.text', '@media (forced-colors: active)': { outline: '1px solid CanvasText', outlineOffset: '-1px' } }));
// At night the rose of the cell is dark on a dark card: a paler line cuts it out.
const inAction = css({ bg: 'ws.cellAction', color: 'ws.onCellAction', _dark: { boxShadow: 'inset 0 0 0 1.5px token(colors.ws.action)' }, '@media (forced-colors: active)': { forcedColorAdjust: 'none', bg: 'Highlight', color: 'HighlightText' } });
const confirmed = cx(tileLine, css({ '--tile-line': 'token(colors.ws.cellSolvedEdge)', bg: 'ws.cellSolved', color: 'ws.cellInk' }));
const ofSolution = cx(tileLine, css({ '--tile-line': 'token(colors.ws.cellGivenEdge)', bg: 'ws.cellGiven', color: 'ws.cellInk' }));
const found = cx(tileLine, css({ '--tile-line': 'color-mix(in srgb, var(--player-color) 34%, token(colors.ws.onSeat))', bg: 'var(--player-color)', color: 'ws.onSeat', '&&[data-current]': { outlineColor: 'ws.seatRing' } }));

// It takes the look of the words it holds, so that they stand where every player reads them.
const correctable = css({ flex: 1, minWidth: 0, margin: 0, padding: 0, border: 0, bg: 'transparent', color: 'inherit', font: 'inherit', letterSpacing: 'inherit', textAlign: 'inherit', overflowWrap: 'inherit', cursor: 'pointer', textDecoration: 'underline dotted 1.5px', textUnderlineOffset: '3px' });
const unseen = css({ srOnly: true });
// Astride the top edge, where the card and the grid have nothing: it comes and goes without moving either.
const onEdge = css({ position: 'absolute', top: '-12px', left: '50%', transform: 'translateX(-50%)', maxWidth: 'calc(100% - 40px)', margin: 0, padding: '0 10px', borderRadius: 'wsTagLarge', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', fontSize: '13px', fontWeight: 'black', lineHeight: '20px' });
const ofAuthor = css({ bg: 'ws.authorClue', color: 'ws.clueText', pointerEvents: 'none' });
// The end of a pill looks shorter than the words under it: it starts 4 px before them.
const onEdgeLeft = css({ '&&': { left: '16px', transform: 'none' } });
// Between the grid and the clue, over neither: the grid slides right down to the 8 px above the card.
const underGrid = css({ '&&': { top: '-8px', fontSize: '12px', lineHeight: '15px' } });
const oneFinder = css({ bg: 'var(--player-color)', color: 'ws.onSeat' });
const manyFinders = css({ bg: 'ws.text', color: 'ws.surface' });

// How far the words of the clue come from, on the side of the word just left.
const SLIDE = '10px';
// The order of the clues in orderClues.
const isAfter = (a: OrderedClue, b: OrderedClue) => (a.startRow - b.startRow || a.startCol - b.startCol || Number(b.across) - Number(a.across)) > 0;

const LONG = { usual: 36, large: 30 };
const LONGEST = 44;
const LONG_WIDE = { usual: 44, large: 32 };
const MANY = 11;

export interface ClueCardProps {
  readonly clue: OrderedClue;
  /** The letters written so far, one per cell of the word. */
  readonly letters: ReadonlyArray<string>;
  /** The letters already confirmed, which nothing changes any more. */
  readonly locked: ReadonlyArray<boolean>;
  /** The letters shown by the solution, which the player did not find. */
  readonly given?: ReadonlyArray<boolean>;
  /** Seat of the player who found each letter of a shared game. */
  readonly seats: ReadonlyArray<number | undefined>;
  /** Who found the word of a shared game, and their seat when they found all of it. */
  readonly foundBy?: { readonly text: string; readonly seat?: number };
  /** Who chose the word, in a grid a player made. */
  readonly author?: string;
  /** Place of the cursor in the word, when it is there. */
  readonly current?: number;
  readonly onLetter: (index: number) => void;
  readonly onPrev?: () => void;
  readonly onNext?: () => void;
  /** For the maintainer: the words of the clue open what corrects them. */
  readonly onCorrect?: () => void;
  /** The word is full and another one is not: « Suivante » leads there, and takes the colour of what comes next. */
  readonly goesOn?: boolean;
}

/** The clue being answered, and the way to the ones around it. */
export function ClueCard({ clue, letters, locked, given = [], seats, foundBy, author, current, onLetter, onPrev, onNext, onCorrect, goesOn = false }: ClueCardProps) {
  const isDesktop = useIsDesktop();
  const textRef = useRef<HTMLParagraphElement>(null);
  const tilesRef = useRef<HTMLDivElement>(null);
  const shown = useRef(clue);
  useLayoutEffect(() => {
    const before = shown.current;
    shown.current = clue;
    if (before.key === clue.key) return;
    play(textRef.current, 'clue', [{ opacity: 0, transform: `translateX(${isAfter(clue, before) ? '' : '-'}${SLIDE})` }, { opacity: 1, transform: 'none' }], { duration: 'geste' });
    play(tilesRef.current, 'clue', [{ opacity: 0 }, { opacity: 1 }], { duration: 'geste' });
  }, [clue]);
  const Arrow = clue.across ? ArrowRight : ArrowDown;
  const long = clue.text.length > (isDesktop ? LONG_WIDE : LONG)[useLargeText() ? 'large' : 'usual'];
  const facts = t(clue.across ? 'play.clue.across' : 'play.clue.down', { count: letters.length });
  const previous = (
    <button type="button" className={cx(step, quiet, focusable, isDesktop && wideStep)} onClick={onPrev} disabled={!onPrev} aria-label={t('play.clue.previous')}>
      <CaretLeft size={18} weight="bold" aria-hidden="true" />
      {isDesktop ? t('play.clue.previous.short') : null}
    </button>
  );
  const next = (
    <button type="button" className={cx(step, goesOn ? inAction : quiet, focusable, isDesktop && wideStep)} onClick={onNext} disabled={!onNext} aria-label={t(goesOn ? 'play.clue.next.toFill' : 'play.clue.next')}>
      {isDesktop ? t('play.clue.next.short') : null}
      <CaretRight size={18} weight="bold" aria-hidden="true" />
    </button>
  );
  // A shortcut for the pointer: the keyboard and screen readers have these cells in the grid.
  const word = (
    <div ref={tilesRef} className={cx(tiles, !isDesktop && letters.length > MANY && manyTiles)} aria-hidden="true">
      {clue.cells.map(({ row, col }, i) => {
        const seat = locked[i] ? seats[i] : undefined;
        const look = seat !== undefined ? found : given[i] ? ofSolution : locked[i] ? confirmed : i === current ? inAction : written;
        return (
          <button key={`${row},${col}`} type="button" tabIndex={-1} className={cx(veil, tile, look)} style={seat !== undefined ? seatColorVars(seat) : undefined} data-current={i === current || undefined} disabled={locked[i]} onMouseDown={(event) => event.preventDefault()} onClick={() => onLetter(i)}>
            {clue.separators?.includes(i) ? <span className={hyphen} data-testid="panel-hyphen" /> : null}
            {letters[i]}
          </button>
        );
      })}
    </div>
  );
  const said = onCorrect ? <button type="button" className={cx(lineVeil, focusable, correctable)} onMouseDown={(event) => event.preventDefault()} onClick={onCorrect} aria-label={t('play.correct.clue', { clue: clue.text })}>{clue.text}</button> : clue.text;
  const chosenBy = author ? <p className={cx(onEdge, ofAuthor, isDesktop ? onEdgeLeft : underGrid)}>{t('play.clue.byAuthor', { author })}</p> : null;
  if (!isDesktop) {
    return (
      <div className={cx(sizes, card)} role="group" aria-label={t('play.clue')}>
        {previous}
        <div className={words}>
          <p ref={textRef} className={cx(text, long && (clue.text.length > LONGEST ? longestText : longText))}>{said}</p>
          {chosenBy}
          <p className={unseen}>{facts}</p>
          {word}
        </div>
        {next}
        {foundBy ? <p className={cx(onEdge, foundBy.seat === undefined ? manyFinders : oneFinder)} style={foundBy.seat === undefined ? undefined : seatColorVars(foundBy.seat)}>{foundBy.text}</p> : null}
      </div>
    );
  }
  return (
    <div className={cx(sizes, card, wideCard)} role="group" aria-label={t('play.clue')}>
      <p className={detail}><Arrow size={14} weight="bold" aria-hidden="true" />{facts}</p>
      <p ref={textRef} className={cx(wideText, long && longWideText)}>{said}</p>
      {chosenBy}
      {word}
      <div className={steps}>{previous}{next}</div>
    </div>
  );
}
