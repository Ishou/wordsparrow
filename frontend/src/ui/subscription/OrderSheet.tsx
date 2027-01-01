import { useState } from 'react';
import { Link } from '@tanstack/react-router';
import { css, cx } from 'styled-system/css';
import { t, type MessageKey } from '@/ui/i18n';
import { button, errorText, primary, quiet } from '@/ui/page/pageStyles';
import { Sheet } from '@/ui/page/Sheet';
import type { Cadence } from './PlanPicker';

const RECAP: Readonly<Record<Cadence, { readonly price: string; readonly periodKey: MessageKey; readonly everyKey: MessageKey; readonly renewalKey: MessageKey }>> = {
  mensuel: { price: '2 € TTC', periodKey: 'v2.abonnement.recap.mensuel.period', everyKey: 'v2.abonnement.recap.mensuel.every', renewalKey: 'v2.abonnement.recap.mensuel.renewal' },
  annuel: { price: '20 € TTC', periodKey: 'v2.abonnement.recap.annuel.period', everyKey: 'v2.abonnement.recap.annuel.every', renewalKey: 'v2.abonnement.recap.annuel.renewal' },
};

// In very large text the value goes under its name, rather than out of the sheet.
const lines = css({ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(max(9em, 40%), 1fr))', margin: 0, borderTop: '1px solid token(colors.ws.line)', fontSize: '15px', lineHeight: '20px', '& > *': { paddingBlock: '8px', borderBottom: '1px solid token(colors.ws.line)' }, '& dt': { paddingRight: '16px', fontWeight: 'bold', color: 'ws.textMuted' }, '& dd': { margin: 0, fontWeight: 'black', textAlign: 'right' } });
const consent = css({ display: 'flex', alignItems: 'flex-start', gap: '12px', padding: '6px 0', fontSize: '15px', lineHeight: '21px', cursor: 'pointer', textWrap: 'pretty', '& a': { color: 'inherit', fontWeight: 'black', textDecoration: 'underline', textUnderlineOffset: '3px' } });
// Drawn here, for the browser's own box stays white at night.
const box = css({
  appearance: 'none', display: 'grid', placeItems: 'center', flex: 'none', width: '26px', height: '26px', margin: '-2px 0 0', border: '2px solid token(colors.ws.controlLine)', borderRadius: 'wsControlSmall', bg: 'ws.surfaceSoft', cursor: 'pointer',
  _checked: { borderColor: 'ws.action', bg: 'ws.action', _before: { content: '""', width: '14px', height: '14px', bg: 'ws.onAction', clipPath: 'polygon(12% 46%, 0 60%, 38% 94%, 100% 20%, 87% 8%, 37% 68%)' } },
  _focusVisible: { outline: '3px solid token(colors.ws.focus)', outlineOffset: '2px' }, '@media (forced-colors: active)': { appearance: 'auto' },
});

export interface OrderSheetProps {
  readonly open: boolean;
  readonly cadence: Cadence;
  readonly pending: boolean;
  readonly error: string | null;
  readonly onPay: () => void;
  readonly onClose: () => void;
}

/** The order read again before paying, with the two consents the law asks for (ADR-0094). */
export function OrderSheet({ open, ...order }: OrderSheetProps) {
  return (
    <Sheet open={open} onClose={order.onClose} title={t('v2.abonnement.order.title')} description={t('v2.abonnement.recap.note', { every: t(RECAP[order.cadence].everyKey) })}>
      <Order {...order} />
    </Sheet>
  );
}

function Order({ cadence, pending, error, onPay, onClose }: Omit<OrderSheetProps, 'open'>) {
  const [terms, setTerms] = useState(false);
  const [waiver, setWaiver] = useState(false);
  const { price, periodKey, renewalKey } = RECAP[cadence];
  return (
    <>
      <dl className={lines}>
        <dt>{t('v2.abonnement.recap.key.offre')}</dt><dd>{t('v2.abonnement.tier.complet')}</dd>
        <dt>{t('v2.abonnement.recap.key.prix')}</dt><dd>{price} {t(periodKey)}</dd>
        <dt>{t('v2.abonnement.recap.key.premierPrelevement')}</dt><dd>{t('v2.abonnement.recap.val.aujourdhui')}</dd>
        <dt>{t('v2.abonnement.recap.key.reconduction')}</dt><dd>{t(renewalKey)}</dd>
      </dl>
      <div>
        <label className={consent}>
          <input type="checkbox" className={box} checked={terms} onChange={(event) => setTerms(event.target.checked)} />
          {/* A new tab, so that reading the terms does not lose the order. */}
          <span>{t('v2.abonnement.consent.cgv.text')}{' '}<Link to="/conditions-abonnement" target="_blank">{t('v2.abonnement.consent.cgv.link')}</Link>.</span>
        </label>
        <label className={consent}>
          <input type="checkbox" className={box} checked={waiver} onChange={(event) => setWaiver(event.target.checked)} />
          <span>{t('v2.abonnement.consent.waiver')}</span>
        </label>
      </div>
      {error ? <p className={errorText} role="alert">{error}</p> : null}
      <button type="button" className={cx(button, primary)} onClick={onPay} disabled={!terms || !waiver || pending} aria-busy={pending || undefined}>{t('v2.abonnement.cta.confirm')}</button>
      <button type="button" className={cx(button, quiet)} onClick={onClose} disabled={pending} aria-busy={pending || undefined}>{t('v2.abonnement.confirm.modify')}</button>
    </>
  );
}
