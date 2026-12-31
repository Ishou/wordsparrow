import { useEffect, useRef, useState } from 'react';
import { Link, useRouteContext } from '@tanstack/react-router';
import { CircleNotch } from '@phosphor-icons/react';
import { css, cx } from 'styled-system/css';
import { NOOP_ANALYTICS, trackSubscribed } from '@/application/analytics';
import { t } from '@/ui/i18n';
import { useAuth } from '@/ui/components/auth';
import { useSubscriber } from '@/ui/components/billing';
import { PerchedBird } from '@/ui/page/NoticePage';
import { button, primary, quiet } from '@/ui/page/pageStyles';
import { SkyPage } from '@/ui/page/SkyPage';
import { plainCard } from '@/ui/player/SettingsRow';
import { NotFoundScreen } from './NotFoundScreen';
import { GateLoadingScreen } from './GateLoadingScreen';
import { useBillingGate } from './useBillingGate';

const card = cx(plainCard, css({ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '12px', padding: '26px 20px 20px', textAlign: 'center' }));
const underSky = css({ marginTop: '26px' });
const title = css({ margin: '6px 0 0', fontFamily: 'wsDisplay', fontSize: '27px', fontWeight: 'semibold', lineHeight: '1.15' });
const text = css({ margin: 0, fontSize: '16px', lineHeight: '24px', textWrap: 'balance' });
const action = css({ marginTop: '8px' });
const spin = css({ flexShrink: 0, animation: 'wsSpin 0.7s linear infinite' });

// Mollie confirms via webhook (ADR-0078); poll whoami until grilles:all lands (fast, then slow background re-check) so the CTA never leads to a stale paywall.
const POLL_INTERVAL_MS = 2000;
const SLOW_POLL_INTERVAL_MS = 30_000;
const TIMEOUT_AFTER_ATTEMPTS = 5;

type ConfirmPhase = 'confirming' | 'active' | 'timeout';

// hasEmail gates the receipt line — pre-W2 sessions may have no email on file (ADR-0082).
function Welcome({ hasEmail }: { readonly hasEmail: boolean }) {
  return (
    <SkyPage ends="garden" backTo="/reglages">
      <div className={underSky}><PerchedBird /></div>
      <div className={card}>
        <h1 className={title}>{t('v2.abonnement.succes.title')}</h1>
        <p className={text}>{t('v2.abonnement.succes.body')}</p>
        {hasEmail ? <p className={text}>{t('v2.abonnement.succes.receipt')}</p> : null}
        <Link to="/grilles" className={cx(button, primary, action)}>{t('v2.abonnement.succes.cta')}</Link>
      </div>
    </SkyPage>
  );
}

export function CheckoutSuccessScreen() {
  const { authClient, analytics = NOOP_ANALYTICS } = useRouteContext({ from: '__root__' });
  const { refresh } = useAuth();
  const subscriber = useSubscriber();
  const [attempts, setAttempts] = useState(0);
  const [hasEmail, setHasEmail] = useState(false);

  useEffect(() => {
    if (!authClient) return;
    let cancelled = false;
    authClient.getMe().then((me) => {
      if (!cancelled) setHasEmail(Boolean(me.email));
    }).catch(() => {});
    return () => { cancelled = true; };
  }, [authClient]);

  // Poll whoami until the capability lands; `subscriber` flipping gates the CTA. Fast burst, then a slow background re-check so a slow webhook self-heals in place.
  useEffect(() => {
    if (subscriber) return;
    let n = 0;
    let timer: ReturnType<typeof setTimeout>;
    const schedule = (delay: number) => {
      timer = setTimeout(() => {
        n += 1;
        // A transient whoami() error mid-poll must not flip the whole app to signed-out.
        void refresh({ preserveStateOnFailure: true });
        setAttempts(n);
        schedule(n >= TIMEOUT_AFTER_ATTEMPTS ? SLOW_POLL_INTERVAL_MS : POLL_INTERVAL_MS);
      }, delay);
    };
    schedule(POLL_INTERVAL_MS);
    return () => clearTimeout(timer);
  }, [subscriber, refresh]);

  const phase: ConfirmPhase = subscriber
    ? 'active'
    : attempts >= TIMEOUT_AFTER_ATTEMPTS
      ? 'timeout'
      : 'confirming';

  const reportedRef = useRef(false);
  useEffect(() => {
    if (!subscriber || reportedRef.current) return;
    reportedRef.current = true;
    trackSubscribed(analytics);
  }, [subscriber, analytics]);

  if (phase === 'active') return <Welcome hasEmail={hasEmail} />;

  const late = phase === 'timeout';
  return (
    <SkyPage title={t('v2.abonnement.page.title')} ends="garden" backTo="/reglages">
      <div className={card}>
        {late ? null : <CircleNotch size={28} weight="bold" aria-hidden="true" className={spin} />}
        <p className={text} role="status">{late ? t('v2.abonnement.succes.timeout') : t('v2.abonnement.succes.confirming')}</p>
        {/* No way to the offer while a payment is being confirmed: it would invite to pay twice. */}
        {late ? <Link to="/compte" className={cx(button, quiet, action)}>{t('v2.abonnement.succes.backCompte')}</Link> : null}
      </div>
    </SkyPage>
  );
}

export function AbonnementSuccesScreen() {
  const gate = useBillingGate();
  const { billingClient } = useRouteContext({ from: '__root__' });
  if (gate === 'loading') return <GateLoadingScreen />;
  if (gate === 'denied') return <NotFoundScreen />;
  if (!billingClient) {
    return (
      <SkyPage title={t('v2.abonnement.page.title')} ends="garden" backTo="/reglages">
        <p className={cx(card, text)} role="status">{t('v2.abonnement.unavailable')}</p>
      </SkyPage>
    );
  }
  return <CheckoutSuccessScreen />;
}
