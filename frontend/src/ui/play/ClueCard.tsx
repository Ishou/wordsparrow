import { ArrowDown, ArrowRight, CaretLeft, CaretRight } from '@phosphor-icons/react';
import { useLayoutEffect, useRef } from 'react';
import { css, cx } from 'styled-system/css';
import type { OrderedClue } from '@/ui/components/grid/orderClues';
import { focusable, veil } from '@/ui/home/homeStyles';
import { t } from '@/ui/i18n';
import { play } from '@/ui/lib/motion';
import { seatColorVars } from '@/ui/lib/playerColor';
import { useIsDesktop } from '@/ui/lib/useIsDesktop';
import { quiet } from '@/ui/page/pageStyles';

const card = css({ position: 'relative', display: 'flex', alignItems: 'center', gap: '8px', height: '84px', padding: '0 10px', borderRadius: '22px', bg: 'ws.surface', color: 'ws.text', fontFamily: 'wsUi', boxShadow: '0 10px 26px -14px rgba(20,40,50,0.6)', '@media (max-width: 359px)': { '--beside': '4px', gap: '4px', paddingInline: '4px' }, _lying: { height: '76px' } });
const wideCard = css({ '&&': { display: 'block', height: 'auto', padding: '22px 20px 20px', borderRadius: '26px', boxShadow: '0 18px 40px -20px rgba(20,40,50,0.5)' } });
// Room for a clue of two lines, so going from one to the next never moves what is around it.
const words = css({ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', gap: '5px' });
const text = css({ display: 'flex', alignItems: 'center', justifyContent: 'center', height: '38px', margin: 0, overflowWrap: 'anywhere', textAlign: 'center', textWrap: 'balance', fontFamily: 'wsClueAlone', fontSize: '18px', fontWeight: 'semibold', lineHeight: '19px' });
const longText = css({ '&&': { fontSize: '14px', lineHeight: '14px' } });
const wideText = css({ display: 'flex', alignItems: 'center', minHeight: '62px', margin: '4px 0 16px -0.04em', overflowWrap: 'anywhere', fontFamily: 'wsClueAlone', fontSize: '28px', fontWeight: 'semibold', lineHeight: '1.1' });
const longWideText = css({ '&&': { fontSize: '20px' } });
const detail = css({ margin: 0, display: 'flex', alignItems: 'center', gap: '4px', fontSize: '13px', fontWeight: 'bold', lineHeight: '17px', color: 'ws.textMuted', '@media (min-width: 1024px) and (pointer: fine)': { fontSize: '14px' } });
const step = css({ display: 'flex', alignItems: 'center', justifyContent: 'center', flex: 'none', width: '44px', height: '44px', padding: 0, border: { base: 0, _strongContrast: '2px solid token(colors.ws.cellEdge)' }, borderRadius: '50%', cursor: 'pointer', _disabled: { opacity: 0.4, cursor: 'not-allowed' } });
const wideStep = css({ '&&': { flex: 1, gap: '6px', height: '46px', borderRadius: '15px', fontSize: '15px', fontWeight: 'black' } });
const steps = css({ display: 'flex', gap: '10px', marginTop: '18px' });
const tiles = css({ '--beside': '2px', '--under': '18px', display: 'flex', justifyContent: 'center', gap: '2px', '@media (min-width: 1024px) and (pointer: fine)': { justifyContent: 'flex-start', gap: '4px' } });
const manyTiles = css({ '&&': { gap: '1px', '--beside': '1px', '--tile-font': 'clamp(10px, 3.3vw, 15px)' } });
const tile = css({ display: 'flex', alignItems: 'center', justifyContent: 'center', flex: '1 1 0', minWidth: 0, maxWidth: '26px', height: '26px', padding: 0, border: { base: 0, _strongContrast: '2px solid token(colors.ws.cellEdge)' }, borderRadius: '6px', fontFamily: 'wsDisplay', fontSize: 'var(--tile-font, 15px)', fontWeight: 'semibold', cursor: 'pointer', '@media (min-width: 1024px) and (pointer: fine)': { maxWidth: '29px', height: '33px', borderRadius: '7px', fontSize: '17px', fontWeight: 'medium' }, _disabled: { cursor: 'default' } });
// The same colours as the cells they stand for; exclusive, since two classes for one property race.
const written = css({ bg: 'ws.surfaceSoft', color: 'ws.text', '@media (forced-colors: active)': { outline: '1px solid CanvasText', outlineOffset: '-1px' } });
const underCursor = css({ bg: 'ws.action', color: 'ws.onAction', '@media (forced-colors: active)': { forcedColorAdjust: 'none', bg: 'Highlight', color: 'HighlightText' } });
const confirmed = css({ bg: 'ws.cellSolved', color: 'ws.khaki', _dark: { color: 'ws.text' }, '&[data-current]': { outline: '2px solid token(colors.ws.action)', outlineOffset: '-2px' } });
const ofSolution = css({ bg: 'ws.markerSoft', color: 'ws.onMarkerSoft', borderColor: 'ws.onMarkerSoft', boxShadow: 'inset 0 -3px token(colors.ws.onMarkerSoft)', '&[data-current]': { outline: '2px solid token(colors.ws.action)', outlineOffset: '-2px' } });
const found = css({ bg: 'var(--player-color)', color: 'ws.onSeat', '&[data-current]': { outline: '2px solid token(colors.ws.seatRing)', outlineOffset: '-2px' } });

const unseen = css({ srOnly: true });
// Astride the top edge, where the card and the grid have nothing: it comes and goes without moving either.
const onEdge = css({ position: 'absolute', top: '-12px', left: '50%', transform: 'translateX(-50%)', maxWidth: 'calc(100% - 40px)', margin: 0, padding: '0 10px', borderRadius: '10px', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', fontSize: '13px', fontWeight: 'black', lineHeight: '20px' });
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

const LONG = 36;
const LONG_WIDE = 44;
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
}

/** The clue being answered, and the way to the ones around it. */
export function ClueCard({ clue, letters, locked, given = [], seats, foundBy, author, current, onLetter, onPrev, onNext }: ClueCardProps) {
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
  const long = clue.text.length > (isDesktop ? LONG_WIDE : LONG);
  const facts = t(clue.across ? 'play.clue.across' : 'play.clue.down', { count: letters.length });
  const previous = (
    <button type="button" className={cx(step, quiet, focusable, isDesktop && wideStep)} onClick={onPrev} disabled={!onPrev} aria-label={t('play.clue.previous')}>
      <CaretLeft size={18} weight="bold" aria-hidden="true" />
      {isDesktop ? t('play.clue.previous.short') : null}
    </button>
  );
  const next = (
    <button type="button" className={cx(step, quiet, focusable, isDesktop && wideStep)} onClick={onNext} disabled={!onNext} aria-label={t('play.clue.next')}>
      {isDesktop ? t('play.clue.next.short') : null}
      <CaretRight size={18} weight="bold" aria-hidden="true" />
    </button>
  );
  // A shortcut for the pointer: the keyboard and screen readers have these cells in the grid.
  const word = (
    <div ref={tilesRef} className={cx(tiles, !isDesktop && letters.length > MANY && manyTiles)} aria-hidden="true">
      {clue.cells.map(({ row, col }, i) => {
        const seat = locked[i] ? seats[i] : undefined;
        const look = seat !== undefined ? found : given[i] ? ofSolution : locked[i] ? confirmed : i === current ? underCursor : written;
        return (
          <button key={`${row},${col}`} type="button" tabIndex={-1} className={cx(veil, tile, look)} style={seat !== undefined ? seatColorVars(seat) : undefined} data-current={i === current || undefined} disabled={locked[i]} onMouseDown={(event) => event.preventDefault()} onClick={() => onLetter(i)}>
            {letters[i]}
          </button>
        );
      })}
    </div>
  );
  const chosenBy = author ? <p className={cx(onEdge, ofAuthor, isDesktop ? onEdgeLeft : underGrid)}>{t('play.clue.byAuthor', { author })}</p> : null;
  if (!isDesktop) {
    return (
      <div className={card} role="group" aria-label={t('play.clue')}>
        {previous}
        <div className={words}>
          <p ref={textRef} className={cx(text, long && longText)}>{clue.text}</p>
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
    <div className={cx(card, wideCard)} role="group" aria-label={t('play.clue')}>
      <p className={detail}><Arrow size={14} weight="bold" aria-hidden="true" />{facts}</p>
      <p ref={textRef} className={cx(wideText, long && longWideText)}>{clue.text}</p>
      {chosenBy}
      {word}
      <div className={steps}>{previous}{next}</div>
    </div>
  );
}
