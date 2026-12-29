import { useEffect, useRef, useState } from 'react';
import { useRouteContext } from '@tanstack/react-router';
import { Check } from '@phosphor-icons/react';
import { css, cx } from 'styled-system/css';
import { NOOP_ANALYTICS, trackCheckoutStarted, trackOfferViewed } from '@/application/analytics';
import { BillingError, type BillingCadence, type BillingClient } from '@/application/billing';
import { useOptionalAuth, type AuthState } from '@/ui/components/auth';
import { useSubscriber } from '@/ui/components/billing';
import { t, type MessageKey } from '@/ui/i18n';
import { Bird } from '@/ui/page/Bird';
import { button, primary } from '@/ui/page/pageStyles';
import { SkyPage } from '@/ui/page/SkyPage';
import { plainCard } from '@/ui/player/SettingsRow';
import { OrderSheet } from '@/ui/subscription/OrderSheet';
import { PlanPicker, type Cadence } from '@/ui/subscription/PlanPicker';
import { AbonnementSection } from './AbonnementSection';
import { CGV_VERSION } from './cgv';
import { GateLoadingScreen } from './GateLoadingScreen';
import { ReceiptsSection } from './ReceiptsSection';
import { SignInSheet } from './SignInSheet';

const WIRE_CADENCE: Readonly<Record<Cadence, BillingCadence>> = { mensuel: 'monthly', annuel: 'yearly' };

const FULL_KEYS: ReadonlyArray<MessageKey> = ['v2.abonnement.feature.complet.history', 'v2.abonnement.feature.complet.generate', 'v2.abonnement.feature.complet.words', 'v2.abonnement.feature.complet.games'];
const FREE_KEYS: ReadonlyArray<MessageKey> = ['v2.abonnement.feature.gratuit.daily', 'v2.abonnement.feature.gratuit.week', 'v2.abonnement.feature.gratuit.started', 'v2.abonnement.feature.gratuit.game'];

const ERROR_MESSAGE_KEY_BY_KIND: Readonly<Record<string, MessageKey>> = {
  'already-subscribed': 'v2.abonnement.error.alreadySubscribed',
  'auth-required': 'v2.abonnement.error.authRequired',
  'provider-unavailable': 'v2.abonnement.error.providerUnavailable',
  'rate-limited': 'v2.abonnement.error.rateLimited',
};
function messageFor(error: unknown): string {
  if (error instanceof BillingError) {
    const key = ERROR_MESSAGE_KEY_BY_KIND[error.kind];
    return key ? t(key) : t('v2.abonnement.error.generic');
  }
  return t('v2.abonnement.error.generic');
}

// On a phone the title stays clear of the sun.
const heading = css({ margin: '18px 0 0', fontFamily: 'wsDisplay', fontSize: '29px', fontWeight: 'semibold', lineHeight: '1.12', color: 'ws.skyText', textAlign: 'center', lg: { margin: '0 0 0 3px', fontSize: '36px', textAlign: 'left' } });
const lead = css({ margin: '6px 0 20px', fontSize: '15px', fontWeight: 'bold', lineHeight: '20px', color: 'ws.skyText', textAlign: 'center', lg: { margin: '6px 3px 34px', fontSize: '17px', textAlign: 'left' } });
const columns = css({ display: 'grid', gap: '18px', lg: { gridTemplateColumns: '1fr 1fr', gap: '28px', alignItems: 'start' } });
const card = cx(plainCard, css({ display: 'flex', flexDirection: 'column', gap: '18px', padding: '20px' }));
const freeCard = css({ position: 'relative' });
const planName = css({ margin: 0, fontFamily: 'wsDisplay', fontSize: '22px', fontWeight: 'semibold', lineHeight: '27px' });
const freeName = css({ margin: 0, fontSize: '17px', fontWeight: 'black', lineHeight: '23px' });
const features = css({ display: 'flex', flexDirection: 'column', gap: '10px', margin: 0, padding: 0, listStyle: 'none', '& li': { display: 'flex', alignItems: 'center', gap: '12px', fontSize: '15.5px', fontWeight: 'bold', lineHeight: '21px', textWrap: 'pretty' } });
const tick = css({ display: 'flex', alignItems: 'center', justifyContent: 'center', width: '26px', height: '26px', flex: 'none', borderRadius: '50%', bg: 'ws.jade', color: 'ws.jadeInk' });
const small = css({ margin: '14px 0 0', fontSize: '14px', fontWeight: 'bold', lineHeight: '20px', color: 'ws.textMuted', textAlign: 'center', textWrap: 'balance' });
// Its feet on the edge of the card, its beak towards the words.
const bird = css({ display: 'none', lg: { display: 'flex', position: 'absolute', right: '26px', bottom: 'calc(100% - 12px)', transform: 'scaleX(-1)' } });
const stack = css({ display: 'flex', flexDirection: 'column', gap: '22px' });

function Features({ keys }: { readonly keys: ReadonlyArray<MessageKey> }) {
  return <ul className={features}>{keys.map((key) => <li key={key}><span className={tick}><Check size={15} weight="bold" aria-hidden="true" /></span>{t(key)}</li>)}</ul>;
}

// A browser that last saw a guest shows them the offer at once, without waiting for the server.
const isGuestAsFarAsKnown = (state?: AuthState) => state?.status === 'loading' && state.lastName === null;

export function AbonnementOffer({ client }: { readonly client: BillingClient }) {
  const [cadence, setCadence] = useState<Cadence>('mensuel');
  const [sheet, setSheet] = useState<'order' | 'signIn' | null>(null);
  const [pending, setPending] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);

  const auth = useOptionalAuth();
  const { authClient, analytics = NOOP_ANALYTICS } = useRouteContext({ from: '__root__' });
  const isGuest = auth?.state.status === 'anon' || isGuestAsFarAsKnown(auth?.state);

  const offerReportedRef = useRef(false);
  useEffect(() => {
    if (offerReportedRef.current || auth?.state.status === 'loading') return;
    offerReportedRef.current = true;
    trackOfferViewed(analytics, isGuest ? 'guest' : 'signed_in');
  }, [analytics, auth?.state.status, isGuest]);

  // Back from the hosted checkout restores this page from the bfcache with pending frozen true (assign never unwinds it); reset so the CTA works again.
  useEffect(() => {
    const reEnableOnRestore = (event: PageTransitionEvent) => {
      if (event.persisted) setPending(false);
    };
    window.addEventListener('pageshow', reEnableOnRestore);
    return () => window.removeEventListener('pageshow', reEnableOnRestore);
  }, []);

  const subscribe = () => {
    setActionError(null);
    setSheet(isGuest ? 'signIn' : 'order');
  };
  const pay = async () => {
    setActionError(null);
    setPending(true);
    try {
      const session = await client.createCheckoutSession('subscriber', WIRE_CADENCE[cadence], { cgvAccepted: true, cgvVersion: CGV_VERSION, withdrawalWaiver: true });
      trackCheckoutStarted(analytics, WIRE_CADENCE[cadence]);
      window.location.assign(session.checkoutUrl);
    } catch (cause) {
      setActionError(messageFor(cause));
      setPending(false);
    }
  };

  return (
    <>
      <h1 className={heading}>{t('v2.abonnement.offer.heroTitle')}</h1>
      <p className={lead}>{t('v2.abonnement.offer.heroSub')}</p>
      <div className={columns}>
        <div>
          <section className={card} aria-label={t('v2.abonnement.tier.complet')}>
            <h2 className={planName}>{t('v2.abonnement.tier.complet')}</h2>
            <Features keys={FULL_KEYS} />
            <PlanPicker value={cadence} onChange={setCadence} />
            <button type="button" className={cx(button, primary)} onClick={subscribe}>{isGuest ? t('v2.abonnement.cta.signIn') : t('v2.abonnement.cta.subscribe')}</button>
          </section>
          <p className={small}>{t('v2.abonnement.reassure')}</p>
        </div>
        <section className={cx(card, freeCard)} aria-label={t('v2.abonnement.tier.gratuit')}>
          <span className={bird}><Bird width={92} /></span>
          <h2 className={freeName}>{t('v2.abonnement.tier.gratuitTous')}</h2>
          <Features keys={FREE_KEYS} />
        </section>
        <ReceiptsSection client={client} onlyIfAny />
      </div>
      <OrderSheet open={sheet === 'order'} cadence={cadence} pending={pending} error={actionError} onPay={() => void pay()} onClose={() => { if (!pending) setSheet(null); }} />
      <SignInSheet open={sheet === 'signIn'} authClient={authClient} onClose={() => setSheet(null)} title={t('v2.abonnement.signIn.title')} description={t('v2.abonnement.signIn.text')} />
    </>
  );
}

export function AbonnementScreen() {
  const auth = useOptionalAuth();
  const { billingClient } = useRouteContext({ from: '__root__' });
  const subscribed = useSubscriber();
  // Visible to everyone; checkout stays auth- + capability-gated server-side (ADR-0078).
  if (auth?.state.status === 'loading' && !(billingClient && isGuestAsFarAsKnown(auth.state))) return <GateLoadingScreen />;
  if (billingClient && !subscribed) return <SkyPage wide backTo="/reglages"><AbonnementOffer client={billingClient} /></SkyPage>;
  return (
    <SkyPage title={t('v2.abonnement.page.title')} backTo="/reglages">
      {billingClient ? (
        <div className={stack}>
          <AbonnementSection client={billingClient} bare />
          <ReceiptsSection client={billingClient} />
        </div>
      ) : <p className={card} role="status">{t('v2.abonnement.unavailable')}</p>}
    </SkyPage>
  );
}
