import { Link } from '@tanstack/react-router';
import { cx } from 'styled-system/css';
import { t, type MessageKey } from '@/ui/i18n';
import { button, primary, textButton } from '@/ui/page/pageStyles';
import { Sheet } from '@/ui/page/Sheet';

// Which gate triggered the sheet — picks the copy. Cosmetic only; the server enforces the lock (ADR-0080 W5b).
export type SheetContext = 'grid' | 'generate' | 'authored';

const COPY: Record<SheetContext, { readonly titleKey: MessageKey; readonly textKey: MessageKey }> = {
  grid: {
    titleKey: 'v2.abonnement.sheet.grid.title',
    textKey: 'v2.abonnement.sheet.grid.text',
  },
  generate: {
    titleKey: 'v2.abonnement.sheet.generate.title',
    textKey: 'v2.abonnement.sheet.generate.text',
  },
  authored: {
    titleKey: 'authored.offer.title',
    textKey: 'v2.abonnement.sheet.authored.text',
  },
};

export function AbonnementSheet({
  open,
  context,
  onClose,
}: {
  readonly open: boolean;
  readonly context: SheetContext;
  readonly onClose: () => void;
}) {
  const { titleKey, textKey } = COPY[context];
  return (
    <Sheet open={open} onClose={onClose} title={t(titleKey)} description={t(textKey)} backdropTestId="abonnement-sheet-backdrop">
      <Link to="/abonnement" className={cx(button, primary)} onClick={onClose}>{t('v2.abonnement.sheet.cta')}</Link>
      <button type="button" className={textButton} onClick={onClose}>{t('common.later')}</button>
    </Sheet>
  );
}
