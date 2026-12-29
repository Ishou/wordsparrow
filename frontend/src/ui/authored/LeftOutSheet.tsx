import { css, cx } from 'styled-system/css';
import { wordInCells, type AuthoredEntry } from '@/domain';
import { focusable } from '@/ui/home/homeStyles';
import { t } from '@/ui/i18n';
import { button, primary, quiet, textButton } from '@/ui/page/pageStyles';
import { Sheet } from '@/ui/page/Sheet';
import { WordStrip } from './WordStrip';

const words = css({ listStyle: 'none', margin: 0, padding: 0, display: 'flex', flexDirection: 'column', gap: '8px' });
const unseen = css({ srOnly: true });

/** The words no grid could hold with the others: go on without them, or change something. */
export function LeftOutSheet({ open, leftOut, enoughWithout, onClose, onWithout, onAgain }: {
  readonly open: boolean;
  readonly leftOut: readonly AuthoredEntry[];
  readonly enoughWithout: boolean;
  readonly onClose: () => void;
  readonly onWithout: () => void;
  /** The same words again: another draw can hold them all. */
  readonly onAgain: () => void;
}) {
  const count = leftOut.length;
  return (
    <Sheet open={open} onClose={onClose} title={t('authored.leftOut.title', { count })} description={t('authored.leftOut.text', { count })}>
      <ul className={words}>
        {leftOut.map(({ word, clue }) => <li key={word}><span className={unseen}>{word}</span><WordStrip onCard clue={clue} word={wordInCells(word)} widest={34} /></li>)}
      </ul>
      {enoughWithout ? <button type="button" className={cx(button, primary)} onClick={onWithout}>{t('authored.leftOut.without', { count })}</button> : null}
      <button type="button" className={cx(button, quiet)} onClick={onAgain}>{t('authored.leftOut.again')}</button>
      <button type="button" className={cx(textButton, focusable)} onClick={onClose}>{t('authored.leftOut.change')}</button>
    </Sheet>
  );
}
