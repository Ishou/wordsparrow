import { X } from '@phosphor-icons/react';
import { css, cx } from 'styled-system/css';
import { wordInCells, type AuthoredEntry } from '@/domain';
import { focusable, sinks } from '@/ui/home/homeStyles';
import { t } from '@/ui/i18n';
import { roundButton } from '@/ui/page/pageStyles';
import { cardTitle, plainCard } from '@/ui/player/SettingsRow';
import { WordStrip } from './WordStrip';

const list = cx(plainCard, css({ '--under': '2px', listStyle: 'none', margin: 0, padding: '4px 14px', '& > li': { paddingBlock: '5px' }, '& > :not(:last-child)': { borderBottom: '1px solid token(colors.ws.line)' } }));
const row = css({ '--beside': '4px', display: 'flex', alignItems: 'center', gap: '4px' });
const pick = css({ '--veil': 'token(colors.ws.action)', flex: 1, minWidth: 0, margin: '0 0 0 -5px', padding: '4px', textAlign: 'left', border: 0, borderRadius: 'wsControlSmall', bg: 'transparent', cursor: 'pointer' });
const bare = css({ marginRight: '-10px', bg: 'transparent', boxShadow: 'none' });
const note = css({ display: 'inline-block', marginTop: '4px', paddingInline: '8px', borderRadius: 'wsTagLarge', bg: 'ws.marker', color: 'ws.onMarker', fontFamily: 'wsUi', fontSize: '13px', fontWeight: 'black', lineHeight: '20px' });

/** The pairs already written, last one first, as they look in a grid; a press takes one back. */
export function WordList({ entries, leftOut, onChange, onRemove }: {
  readonly entries: readonly AuthoredEntry[];
  /** Those that no grid could hold with the others. */
  readonly leftOut: readonly AuthoredEntry[];
  readonly onChange: (entry: AuthoredEntry) => void;
  readonly onRemove: (entry: AuthoredEntry) => void;
}) {
  return (
    <section>
      <h2 className={cardTitle}>{t('authored.words')}</h2>
      <ul className={list}>
        {[...entries].reverse().map((entry) => (
          <li key={entry.word} className={row}>
            <button type="button" className={cx(pick, focusable, sinks)} aria-label={t(leftOut.includes(entry) ? 'authored.words.edit.leftOut' : 'authored.words.edit', { word: entry.word, clue: entry.clue })} onClick={() => onChange(entry)}>
              <WordStrip clue={entry.clue} word={wordInCells(entry.word)} widest={34} />
              {leftOut.includes(entry) ? <span className={note}>{t('authored.words.leftOut')}</span> : null}
            </button>
            <button type="button" className={cx(roundButton, bare, focusable)} aria-label={t('authored.words.remove', { word: entry.word })} onClick={() => onRemove(entry)}>
              <X size={18} weight="bold" aria-hidden="true" />
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}
