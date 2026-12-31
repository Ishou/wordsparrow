import { useEffect, useState } from 'react';
import { Link } from '@tanstack/react-router';
import { css, cx } from 'styled-system/css';
import { Skeleton } from '@/design-system';
import { useWaited } from '@/ui/lib/useWaited';
import { button, errorText, partsAppear, pastWords, primary, quiet, rowPastWords } from '@/ui/page/pageStyles';
import { Sheet } from '@/ui/page/Sheet';
import { cardTitle, plainCard } from '@/ui/player/SettingsRow';
import { pill, pillGood, pillMuted, pillWait } from './statusPill';
import { t, type MessageKey } from '@/ui/i18n';
import { BillingError, type BillingClient, type SubscriptionView } from '@/application/billing';
import { useSubscriber, useSubscription } from '@/ui/components/billing';
import { useBillingGate } from './useBillingGate';

type Etat = 'free' | 'actif' | 'pending' | 'expire' | 'past_due';

const card = cx(plainCard, pastWords, css({ display: 'flex', flexDirection: 'column', gap: '14px', padding: '18px' }));
const tierLine = css({ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '12px' });
const tierName = css({ fontFamily: 'wsDisplay', fontWeight: 'semibold', fontSize: '20px', lineHeight: '26px' });
const periodLine = css({ display: 'block', marginTop: '2px', fontSize: '14.5px', fontWeight: 'bold', lineHeight: '20px', color: 'ws.textMuted' });
const note = css({ margin: 0, fontSize: '15px', lineHeight: '22px' });
const contactLink = css({ color: 'inherit', fontWeight: 'black', textDecoration: 'underline', textUnderlineOffset: '2px' });
const srOnly = css({ srOnly: true });
const waitingPeriod = css({ margin: '6px 0 5px' });
const failure = css({ margin: 0, fontSize: '15px', fontWeight: 'bold', lineHeight: '20px', color: 'ws.danger' });

function etatFor(subscription: SubscriptionView | null): Etat {
  if (!subscription) return 'free';
  switch (subscription.status) {
    case 'active':
      return 'actif';
    // Failed renewal; identity keeps the user on SUBSCRIBER so access continues while retries run.
    case 'past_due':
      return 'past_due';
    case 'pending_cancellation':
      return 'pending';
    // billing spells the ended state 'canceled' (one l); accept both.
    case 'expired':
    case 'canceled':
      return 'expire';
    default:
      return 'free';
  }
}

const TIER_LABEL: Record<Etat, MessageKey> = { actif: 'v2.abonnement.tier.complet', pending: 'v2.abonnement.tier.complet', past_due: 'v2.abonnement.tier.complet', expire: 'v2.abonnement.tier.gratuite', free: 'v2.abonnement.tier.gratuite' };

function periodDateFr(iso: string): string {
  return new Intl.DateTimeFormat('fr-FR', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' }).format(new Date(iso));
}

function periodLabelFor(etat: Etat, periodEnd: string | null): string | null {
  if (periodEnd === null) return null;
  const date = periodDateFr(periodEnd);
  if (etat === 'actif') return t('v2.abonnement.period.renewal', { date });
  if (etat === 'pending') return t('v2.abonnement.period.activeUntil', { date });
  if (etat === 'expire') return t('v2.abonnement.period.ended', { date });
  return null;
}

// Only an actually-ended subscription gets a badge; never-subscribed stays a neutral, unbadged "Version gratuite".
function StatusPill({ etat }: { readonly etat: Etat }) {
  if (etat === 'actif') return <span className={cx(pill, pillGood)}>{t('v2.abonnement.status.actif')}</span>;
  if (etat === 'past_due') return <span className={cx(pill, pillWait)}>{t('v2.abonnement.status.pastDue')}</span>;
  if (etat === 'pending') return <span className={cx(pill, pillMuted)}>{t('v2.abonnement.status.pending')}</span>;
  if (etat === 'expire') return <span className={cx(pill, pillMuted)}>{t('v2.abonnement.status.expire')}</span>;
  return null;
}

function cancelErrorMessage(error: unknown): string {
  if (error instanceof BillingError && error.kind === 'no-active-subscription') {
    return t('v2.abonnement.cancel.error.noActive');
  }
  return t('v2.abonnement.cancel.error.generic');
}

function reactivateErrorMessage(error: unknown): string {
  if (error instanceof BillingError && error.kind === 'no-active-subscription') {
    return t('v2.abonnement.reactivate.error.noActive');
  }
  if (error instanceof BillingError && error.kind === 'provider-unavailable') {
    return t('v2.abonnement.reactivate.error.providerUnavailable');
  }
  return t('v2.abonnement.reactivate.error.generic');
}

interface AbonnementSectionProps {
  readonly client: BillingClient;
  /** Without its heading, where the page's title already says it. */
  readonly bare?: boolean;
}

function AbonnementPanel({ client, bare }: AbonnementSectionProps) {
  const { subscription, loading, error, refetch } = useSubscription(client);
  const subscriber = useSubscriber();
  const waited = useWaited(loading && subscription === null);
  const [confirming, setConfirming] = useState(false);
  const [canceling, setCanceling] = useState(false);
  const [cancelError, setCancelError] = useState<string | null>(null);
  const [reactivating, setReactivating] = useState(false);
  const [reactivateError, setReactivateError] = useState<string | null>(null);

  useEffect(() => {
    if (confirming) setCancelError(null);
  }, [confirming]);

  async function confirmCancel() {
    setCanceling(true);
    setCancelError(null);
    try {
      await client.cancelSubscription();
      setConfirming(false);
      refetch();
    } catch (cause) {
      setCancelError(cancelErrorMessage(cause));
    } finally {
      setCanceling(false);
    }
  }

  async function reactivate() {
    setReactivating(true);
    setReactivateError(null);
    try {
      await client.reactivateSubscription();
      refetch();
    } catch (cause) {
      setReactivateError(reactivateErrorMessage(cause));
    } finally {
      setReactivating(false);
    }
  }

  // No subscription is a 404 (no-active-subscription), not a failure: that's the free état.
  const noSubscription = error instanceof BillingError && error.kind === 'no-active-subscription';
  const loadFailed = error !== null && !noSubscription;
  const etat = noSubscription ? 'free' : etatFor(subscription);
  const periodLabel = periodLabelFor(etat, subscription?.periodEnd ?? null);

  return (
    <nav aria-label={t('v2.abonnement.section.title')}>
      {bare ? null : <h2 className={cardTitle}>{t('v2.abonnement.section.title')}</h2>}
      <div className={cx(card, waited && partsAppear)}>
        {loading && subscription === null ? (
          <>
            <p className={srOnly} role="status" aria-busy="true">{t('v2.abonnement.loading')}</p>
            <div>
              <span className={tierLine}>
                <span className={tierName}>{subscriber ? t('v2.abonnement.tier.complet') : t('v2.abonnement.tier.gratuite')}</span>
                {subscriber ? <Skeleton tone="onCard" width={48} height={26} radius="var(--radii-ws-tag)" /> : null}
              </span>
              {subscriber ? <Skeleton tone="onCard" width={210} height={11} radius={6} className={waitingPeriod} /> : null}
            </div>
            {subscriber ? null : <Skeleton tone="onCard" height={44} radius={12} />}
            <div className={rowPastWords}><Skeleton tone="onCard" height={54} radius="var(--radii-ws-control)" /></div>
          </>
        ) : loadFailed ? (
          <>
            <p className={failure} role="status">{t('v2.abonnement.loadError')}</p>
            <button type="button" className={cx(button, quiet)} onClick={refetch}>{t('common.retry')}</button>
          </>
        ) : (
          <>
            <div>
              <span className={tierLine}>
                <span className={tierName}>{t(TIER_LABEL[etat])}</span>
                <StatusPill etat={etat} />
              </span>
              {periodLabel !== null ? <span className={periodLine}>{periodLabel}</span> : null}
            </div>

            {etat === 'past_due' ? (
              <>
                <p className={note}>
                  {t('v2.abonnement.pastDue.note')}{' '}
                  <a className={contactLink} href="mailto:contact@wordsparrow.io">
                    contact@wordsparrow.io
                  </a>
                  .
                </p>
              </>
            ) : null}

            {etat === 'actif' || etat === 'past_due' ? (
              <button type="button" className={cx(button, quiet)} onClick={() => setConfirming(true)}>
                {t('v2.abonnement.cancel.trigger')}
              </button>
            ) : null}

            {etat === 'pending' ? (
              <>
                <p className={note}>{t('v2.abonnement.pending.note')}</p>
                {reactivateError !== null ? (
                  <p className={errorText} role="alert">
                    {reactivateError}
                  </p>
                ) : null}
                <button
                  type="button"
                  className={cx(button, primary)}
                  disabled={reactivating}
                  aria-busy={reactivating || undefined}
                  onClick={() => void reactivate()}
                >
                  {reactivating ? t('v2.abonnement.reactivate.pending') : t('v2.abonnement.reactivate.cta')}
                </button>
              </>
            ) : null}

            {etat === 'expire' ? (
              <>
                <p className={note}>{t('v2.abonnement.expire.note')}</p>
                <Link to="/abonnement" className={cx(button, primary)}>
                  {t('v2.abonnement.expire.cta')}
                </Link>
              </>
            ) : null}

            {etat === 'free' ? (
              <>
                <p className={note}>{t('v2.abonnement.free.note')}</p>
                <Link to="/abonnement" className={cx(button, primary)}>
                  {t('v2.abonnement.free.cta')}
                </Link>
              </>
            ) : null}
          </>
        )}
      </div>

      <Sheet open={confirming} onClose={() => setConfirming(false)} title={t('v2.abonnement.cancelDialog.title')} description={subscription?.periodEnd ? t('v2.abonnement.cancelDialog.bodyUntil', { date: periodDateFr(subscription.periodEnd) }) : t('v2.abonnement.cancelDialog.body')}>
        {cancelError !== null ? <p className={errorText} role="alert">{cancelError}</p> : null}
        <button type="button" className={cx(button, primary)} disabled={canceling} aria-busy={canceling || undefined} onClick={() => void confirmCancel()}>
          {canceling ? t('v2.abonnement.cancelDialog.confirming') : t('v2.abonnement.cancelDialog.confirm')}
        </button>
        <button type="button" className={cx(button, quiet)} onClick={() => setConfirming(false)}>{t('v2.abonnement.cancelDialog.keep')}</button>
      </Sheet>
    </nav>
  );
}

// "Ton abonnement" manage section; gated like the other abonnement surfaces (cosmetic — server enforces, ADR-0078).
export function AbonnementSection(props: AbonnementSectionProps) {
  const gate = useBillingGate();
  if (gate !== 'allowed') return null;
  return <AbonnementPanel {...props} />;
}
