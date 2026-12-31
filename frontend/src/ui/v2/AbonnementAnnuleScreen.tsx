import { Link } from '@tanstack/react-router';
import { css, cx } from 'styled-system/css';
import { t } from '@/ui/i18n';
import { button, primary } from '@/ui/page/pageStyles';
import { SkyPage } from '@/ui/page/SkyPage';
import { plainCard } from '@/ui/player/SettingsRow';
import { NotFoundScreen } from './NotFoundScreen';
import { GateLoadingScreen } from './GateLoadingScreen';
import { useBillingGate } from './useBillingGate';

const card = cx(plainCard, css({ display: 'flex', flexDirection: 'column', gap: '12px', padding: '20px' }));
const status = css({ margin: 0, fontSize: '18px', fontWeight: 'black', lineHeight: '24px' });
const lede = css({ margin: '0 0 6px', fontSize: '16px', lineHeight: '24px' });

export function CheckoutCancelScreen() {
  return (
    <SkyPage title={t('v2.abonnement.annule.title')} ends="garden" backTo="/reglages">
      <div className={card}>
        <p className={status} role="status">{t('v2.abonnement.annule.status')}</p>
        <p className={lede}>{t('v2.abonnement.annule.lede')}</p>
        <Link to="/abonnement" className={cx(button, primary)}>{t('v2.abonnement.annule.offer')}</Link>
      </div>
    </SkyPage>
  );
}

export function AbonnementAnnuleScreen() {
  const gate = useBillingGate();
  if (gate === 'loading') return <GateLoadingScreen />;
  if (gate === 'denied') return <NotFoundScreen />;
  return <CheckoutCancelScreen />;
}
