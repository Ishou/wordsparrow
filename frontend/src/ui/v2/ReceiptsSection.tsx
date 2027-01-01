import { useEffect, useState } from 'react';
import { css, cx } from 'styled-system/css';
import { wordsNotReady } from '@/design-system/notReady';
import { Skeleton } from '@/design-system';
import { focusable, lineVeil } from '@/ui/home/homeStyles';
import { useWaited } from '@/ui/lib/useWaited';
import { appears } from '@/ui/page/pageStyles';
import { cardTitle, plainCard } from '@/ui/player/SettingsRow';
import { pill, pillBad, pillGood, pillMuted, pillWait } from './statusPill';
import { t, type MessageKey } from '@/ui/i18n';
import type { BillingClient, Receipt } from '@/application/billing';
import { useBillingGate } from './useBillingGate';

const card = cx(plainCard, css({ padding: '4px 18px' }));
const list = css({ listStyle: 'none', margin: 0, padding: 0, '& > :not(:last-child)': { borderBottom: '1px solid token(colors.ws.line)' } });
const row = css({ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: '12px', minHeight: '52px' });
const dateText = css({ flex: '1 1 6em', minWidth: 0, fontSize: '15.5px', fontWeight: 'bold' });
const amountText = css({ flex: 'none', fontSize: '15.5px', fontWeight: 'black', fontVariantNumeric: 'tabular-nums' });
const more = cx(css({ width: '100%', minHeight: '52px', padding: 0, border: 0, borderTop: '1px solid token(colors.ws.line)', bg: 'transparent', color: 'inherit', fontFamily: 'inherit', fontSize: '15.5px', fontWeight: 'black', cursor: 'pointer' }), wordsNotReady);
const srOnly = css({ srOnly: true });
const failed = css({ color: 'ws.danger' });
const message = css({ margin: 0, padding: '14px 0', fontSize: '15px', fontWeight: 'bold', lineHeight: '22px', color: 'ws.textMuted' });

// Receipt status is Mollie's open wire string; map the full set so no value leaks English.
const STATUS_LABEL_KEY: Record<string, MessageKey> = {
  paid: 'v2.abonnement.receipt.status.paid',
  pending: 'v2.abonnement.receipt.status.pending',
  open: 'v2.abonnement.receipt.status.pending',
  authorized: 'v2.abonnement.receipt.status.authorized',
  failed: 'v2.abonnement.receipt.status.failed',
  expired: 'v2.abonnement.receipt.status.expired',
  canceled: 'v2.abonnement.receipt.status.canceled',
  refunded: 'v2.abonnement.receipt.status.refunded',
};

function statusLabel(status: string): string {
  // Fallback is a last resort for an unforeseen provider status; the map above covers Mollie's set.
  const key = STATUS_LABEL_KEY[status];
  return key ? t(key) : status.charAt(0).toUpperCase() + status.slice(1);
}

function statusPillClass(status: string): string {
  if (status === 'paid') return cx(pill, pillGood);
  if (status === 'pending' || status === 'open' || status === 'authorized') return cx(pill, pillWait);
  if (status === 'failed') return cx(pill, pillBad);
  return cx(pill, pillMuted);
}

function receiptDateFr(iso: string): string {
  return new Intl.DateTimeFormat('fr-FR', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' }).format(new Date(iso));
}

function amountFr(minorUnits: number, currency: string): string {
  return new Intl.NumberFormat('fr-FR', { style: 'currency', currency }).format(minorUnits / 100);
}

type LoadState = 'loading' | 'loaded' | 'error';

// Receipts load a page at a time; "Voir plus" fetches the next page (ADR-0003 §6 cursor pagination).
const PAGE_SIZE = 5;

interface ReceiptsSectionProps {
  readonly client: BillingClient;
  /** Shows nothing until a first receipt is found, where most visitors never paid. */
  readonly onlyIfAny?: boolean;
}

function ReceiptsPanel({ client, onlyIfAny = false }: ReceiptsSectionProps) {
  const [receipts, setReceipts] = useState<Receipt[]>([]);
  const [nextCursor, setNextCursor] = useState<string | null>(null);
  const [state, setState] = useState<LoadState>('loading');
  const [loadingMore, setLoadingMore] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const waited = useWaited(state === 'loading');

  useEffect(() => {
    let cancelled = false;
    setState('loading');
    client
      .listReceipts(undefined, PAGE_SIZE)
      .then((page) => {
        if (cancelled) return;
        setReceipts(page.receipts);
        setNextCursor(page.nextCursor);
        setState('loaded');
      })
      .catch(() => {
        if (!cancelled) setState('error');
      });
    return () => { cancelled = true; };
  }, [client, attempt]);

  async function loadMore() {
    if (nextCursor === null || loadingMore) return;
    setLoadingMore(true);
    try {
      const page = await client.listReceipts(nextCursor, PAGE_SIZE);
      setReceipts((prev) => [...prev, ...page.receipts]);
      setNextCursor(page.nextCursor);
    } catch {
      // A failed "voir plus" keeps the rows already shown; the cursor stays so a retry is possible.
    } finally {
      setLoadingMore(false);
    }
  }

  if (onlyIfAny && receipts.length === 0) return null;
  return (
    <nav aria-label={t('v2.abonnement.receipt.section.title')}>
      <h2 className={cardTitle}>{t('v2.abonnement.receipt.section.title')}</h2>
      <div className={card}>
        {state === 'loading' ? (
          <>
            <p className={srOnly} role="status" aria-busy="true">{t('v2.abonnement.receipt.loading')}</p>
            <div className={list}>
              {[136, 124, 130].map((width) => <div key={width} className={row}><span className={dateText}><Skeleton tone="onCard" width={width} height={11} radius={6} /></span><Skeleton tone="onCard" width={44} height={11} radius={6} /><Skeleton tone="onCard" width={47} height={26} radius="var(--radii-ws-tag)" /></div>)}
            </div>
          </>
        ) : state === 'error' ? (
          <>
            <p className={cx(message, failed)} role="status">{t('v2.abonnement.receipt.loadError')}</p>
            <button type="button" className={cx(more, focusable, lineVeil)} onClick={() => setAttempt((n) => n + 1)}>{t('common.retry')}</button>
          </>
        ) : receipts.length === 0 ? (
          <p className={message}>{t('v2.abonnement.receipt.empty')}</p>
        ) : (
          <>
            <ul className={cx(list, waited && appears)}>
              {receipts.map((receipt) => (
                <li key={receipt.paidAt} className={row}>
                  <span className={dateText}>{receiptDateFr(receipt.paidAt)}</span>
                  <span className={amountText}>{amountFr(receipt.amountMinorUnits, receipt.currency)}</span>
                  <span className={statusPillClass(receipt.status)}>{statusLabel(receipt.status)}</span>
                </li>
              ))}
            </ul>
            {nextCursor !== null ? (
              <button type="button" className={cx(more, focusable, lineVeil)} onClick={() => void loadMore()} disabled={loadingMore} aria-busy={loadingMore || undefined}>
                {loadingMore ? t('common.loading') : t('v2.abonnement.receipt.more')}
              </button>
            ) : null}
          </>
        )}
      </div>
    </nav>
  );
}

// "Tes reçus" payment history; gated like the abonnement surfaces (cosmetic — server enforces, ADR-0078).
export function ReceiptsSection(props: ReceiptsSectionProps) {
  const gate = useBillingGate();
  if (gate !== 'allowed') return null;
  return <ReceiptsPanel {...props} />;
}
