import { ArrowDown, ArrowRight, CaretLeft, CaretRight } from '@phosphor-icons/react';
import { css, cx } from 'styled-system/css';
import type { OrderedClue } from '@/ui/components/grid/orderClues';
import { focusable, veil } from '@/ui/home/homeStyles';
import { t } from '@/ui/i18n';
import { useIsDesktop } from '@/ui/lib/useIsDesktop';
import { quiet } from '@/ui/page/pageStyles';

const card = css({ display: 'flex', alignItems: 'center', gap: '6px', padding: '10px', borderRadius: '22px', bg: 'ws.surface', color: 'ws.text', fontFamily: 'wsUi', boxShadow: '0 10px 26px -14px rgba(20,40,50,0.6)' });
const wideCard = css({ '&&': { display: 'block', padding: '22px 20px 20px', borderRadius: '26px', boxShadow: '0 18px 40px -20px rgba(20,40,50,0.5)' } });
// Room for a clue of two lines, so going from one to the next never moves what is around it.
const words = css({ flex: 1, minWidth: 0, minHeight: '64px', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: '3px', textAlign: 'center' });
const text = css({ margin: 0, overflowWrap: 'anywhere', fontSize: '19px', fontWeight: 'black', lineHeight: '1.13' });
const longText = css({ '&&': { fontSize: '15px' } });
const wideText = css({ display: 'flex', alignItems: 'center', minHeight: '62px', margin: '4px 0 16px -0.04em', overflowWrap: 'anywhere', fontFamily: 'wsDisplay', fontSize: '28px', fontWeight: 'semibold', lineHeight: '1.1' });
const longWideText = css({ '&&': { fontSize: '20px' } });
const detail = css({ margin: 0, display: 'flex', alignItems: 'center', gap: '4px', fontSize: '13px', fontWeight: 'bold', lineHeight: '17px', color: 'ws.textMuted', '@media (min-width: 1024px) and (pointer: fine)': { fontSize: '14px' } });
const step = css({ display: 'flex', alignItems: 'center', justifyContent: 'center', flex: 'none', width: '44px', height: '44px', padding: 0, border: 0, borderRadius: '50%', cursor: 'pointer', _disabled: { opacity: 0.4, cursor: 'not-allowed' } });
const wideStep = css({ '&&': { flex: 1, gap: '6px', height: '46px', borderRadius: '15px', fontSize: '15px', fontWeight: 'black' } });
const steps = css({ display: 'flex', gap: '10px', marginTop: '18px' });
const tiles = css({ display: 'flex', gap: '4px' });
const tile = css({ display: 'flex', alignItems: 'center', justifyContent: 'center', flex: '1 1 0', minWidth: 0, maxWidth: '29px', height: '33px', padding: 0, border: 0, borderRadius: '7px', bg: 'ws.surfaceSoft', color: 'ws.text', fontFamily: 'wsDisplay', fontSize: '17px', fontWeight: 'medium', cursor: 'pointer', _disabled: { cursor: 'default' }, '&[data-current]': { bg: 'ws.action', color: 'ws.onAction' } });

const LONG = 44;

export interface ClueCardProps {
  readonly clue: OrderedClue;
  /** The letters written so far, one per cell of the word. */
  readonly letters: ReadonlyArray<string>;
  /** The letters already confirmed, which nothing changes any more. */
  readonly locked: ReadonlyArray<boolean>;
  /** Place of the cursor in the word, when it is there. */
  readonly current?: number;
  readonly onLetter: (index: number) => void;
  readonly onPrev?: () => void;
  readonly onNext?: () => void;
}

/** The clue being answered, and the way to the ones around it. */
export function ClueCard({ clue, letters, locked, current, onLetter, onPrev, onNext }: ClueCardProps) {
  const isDesktop = useIsDesktop();
  const Arrow = clue.across ? ArrowRight : ArrowDown;
  const long = clue.text.length > LONG;
  const facts = (
    <p className={detail}>
      <Arrow size={14} weight="bold" aria-hidden="true" />
      {t(clue.across ? 'play.clue.across' : 'play.clue.down', { count: letters.length })}
    </p>
  );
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
  if (!isDesktop) {
    return (
      <div className={card} role="group" aria-label={t('play.clue')}>
        {previous}
        <div className={words}>
          <p className={cx(text, long && longText)}>{clue.text}</p>
          {facts}
        </div>
        {next}
      </div>
    );
  }
  return (
    <div className={cx(card, wideCard)} role="group" aria-label={t('play.clue')}>
      {facts}
      <p className={cx(wideText, long && longWideText)}>{clue.text}</p>
      {/* A shortcut for the mouse: the keyboard and screen readers have these cells in the grid. */}
      <div className={tiles} aria-hidden="true">
        {clue.cells.map(({ row, col }, i) => (
          <button key={`${row},${col}`} type="button" tabIndex={-1} className={cx(veil, tile)} data-current={i === current || undefined} disabled={locked[i]} onMouseDown={(event) => event.preventDefault()} onClick={() => onLetter(i)}>
            {letters[i]}
          </button>
        ))}
      </div>
      <div className={steps}>{previous}{next}</div>
    </div>
  );
}
