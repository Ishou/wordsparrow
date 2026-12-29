import type { CSSProperties, ReactNode } from 'react';
import { css } from 'styled-system/css';
import { Cell, DefCell } from '@/design-system';
import type { WordInCells } from '@/domain';

const strip = css({ display: 'flex', alignItems: 'center', gap: '3px', width: '100%', minWidth: 0, minHeight: '56px' });
const definition = css({ flex: 'none', width: '56px' });
const room = css({ position: 'relative', flex: 1, minWidth: 0, containerType: 'inline-size' });
const cells = css({
  display: 'grid', gap: '3px', gridTemplateColumns: 'repeat(var(--all), minmax(0, var(--widest)))',
  // Beside a clue one can read, a long word takes two rows on a phone.
  '&[data-long]': { '@container (max-width: 419px)': { gridTemplateColumns: 'repeat(var(--half), minmax(0, 26.5px))' } },
});
const cell = css({ position: 'relative', containerType: 'inline-size' });
const letter = css({ display: 'block', fontSize: '28cqw' });
const joint = css({ position: 'absolute', zIndex: 1, top: 'calc(50% - 1.5px)', left: '-6.5px', width: '10px', height: '3px', borderRadius: '2px', bg: 'ws.arrow' });
const ONE_ROW = 9;

export interface WordStripProps {
  readonly clue: string;
  readonly word: WordInCells;
  /** Cells drawn, those still empty included. */
  readonly length?: number;
  /** What is being written: its colours are those of a word in play. */
  readonly writing?: 'word' | 'clue';
  /** The cell the next letter goes to. */
  readonly cursor?: number;
  readonly widest?: number;
  /** On a white card, where white cells would not show. */
  readonly onCard?: boolean;
  readonly children?: ReactNode;
}

/** A word as it stands in a grid: its clue, then its letters. Decoration, the words around it say the same. */
export function WordStrip({ clue, word: { letters, separators }, length = letters.length, writing, cursor, widest = 44, onCard = false, children }: WordStripProps) {
  const style = { '--all': length, '--half': Math.ceil(length / 2), '--widest': `${widest}px` } as CSSProperties;
  return (
    <span className={strip}>
      <span className={definition} aria-hidden="true"><DefCell clues={[clue]} authorClues={[true]} activeClue={writing ? 0 : undefined} /></span>
      <span className={room}>
        <span className={cells} data-long={length > ONE_ROW ? '' : undefined} style={style} aria-hidden="true">
          {Array.from({ length }, (_, i) => (
            <span key={i} className={cell}>
              {separators.includes(i) ? <span className={joint} /> : null}
              <span className={letter}>
                <Cell letter={letters[i]} state={writing === 'word' && i === cursor ? 'active' : writing || onCard ? 'activeWord' : letters[i] ? 'filled' : 'empty'} arrows={i === 0 ? ['right'] : []} />
              </span>
            </span>
          ))}
        </span>
        {children}
      </span>
    </span>
  );
}
