import type { ReactNode } from 'react';
import { css, cx } from 'styled-system/css';
import { t } from '@/ui/i18n';
import { button, danger, quiet, rowPastWords } from '@/ui/page/pageStyles';
import { Sheet } from '@/ui/page/Sheet';

const row = cx(rowPastWords, css({ display: 'flex', gap: '10px' }));

/** Asks before erasing a grid: its link may already be in other hands. */
export function RemoveSheet({ open, busy, failure, onClose, onConfirm }: { readonly open: boolean; readonly busy: boolean; readonly failure?: ReactNode; readonly onClose: () => void; readonly onConfirm: () => void }) {
  return (
    <Sheet open={open} onClose={() => { if (!busy) onClose(); }} role="alertdialog" title={t('authored.remove.title')} description={t('authored.remove.text')}>
      {failure}
      <div className={row}>
        <button type="button" className={cx(button, quiet)} onClick={() => { if (!busy) onClose(); }} aria-disabled={busy || undefined} aria-busy={busy || undefined}>{t('common.cancel')}</button>
        <button type="button" className={cx(button, danger)} onClick={() => { if (!busy) onConfirm(); }} aria-disabled={busy || undefined} aria-busy={busy || undefined}>{t('authored.remove.confirm')}</button>
      </div>
    </Sheet>
  );
}
