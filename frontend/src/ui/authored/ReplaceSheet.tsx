import { cx } from 'styled-system/css';
import { t } from '@/ui/i18n';
import { button, danger, quiet } from '@/ui/page/pageStyles';
import { Sheet } from '@/ui/page/Sheet';

/** Asks before the words being written make way for others. */
export function ReplaceSheet({ count, onClose, onReplace, onKeep }: {
  /** Of the words that would go; closed without one. */
  readonly count: number;
  readonly onClose: () => void;
  readonly onReplace: () => void;
  readonly onKeep: () => void;
}) {
  return (
    <Sheet open={count > 0} onClose={onClose} role="alertdialog" title={t('authored.replace.title')} description={t('authored.replace.text', { count })}>
      <button type="button" className={cx(button, danger)} onClick={onReplace}>{t('authored.replace.confirm')}</button>
      <button type="button" className={cx(button, quiet)} onClick={onKeep}>{t('authored.replace.keep')}</button>
    </Sheet>
  );
}
