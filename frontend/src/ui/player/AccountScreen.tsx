import { useEffect, useState, type ReactNode } from 'react';
import { useRouteContext } from '@tanstack/react-router';
import { Devices, EnvelopeSimple, GoogleLogo, SignOut } from '@phosphor-icons/react';
import { css, cx } from 'styled-system/css';
import { Skeleton } from '@/design-system';
import type { AuthClient, GetMeResult } from '@/application/auth';
import { useAnnouncer } from '@/ui/components/a11y/Announcer';
import { useAuth } from '@/ui/components/auth';
import { useSubscriber } from '@/ui/components/billing';
import { useToast } from '@/ui/components/primitives';
import { t } from '@/ui/i18n';
import { SkyPage } from '@/ui/page/SkyPage';
import { AbonnementSection } from '@/ui/v2/AbonnementSection';
import { ReceiptsSection } from '@/ui/v2/ReceiptsSection';
import { EraseData } from './EraseData';
import { GuestCard } from './PlayerCard';
import { PseudonymCard } from './PseudonymCard';
import { cardTitle, settingsCard, SettingsRow } from './SettingsRow';
import { SyncRow } from './SyncRow';

const page = css({ lg: { display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', columnGap: '28px', alignItems: 'start' } });
const side = css({ display: 'flex', flexDirection: 'column', gap: '18px', minWidth: 0, lg: { gap: '20px' } });
// On a phone a subscriber has it one page before; anyone else only finds past receipts here.
const below = css({ marginTop: '18px', lg: { marginTop: 0 } });
const computerOnly = css({ display: 'none', lg: { display: 'flex' } });

function Group({ title, children }: { readonly title: string; readonly children: ReactNode }) {
  return <section><h2 className={cardTitle}>{title}</h2><ul className={settingsCard}>{children}</ul></section>;
}

function Account({ authClient, displayName }: { readonly authClient: AuthClient; readonly displayName: string }) {
  const { refresh } = useAuth();
  const { progressSyncService, billingClient } = useRouteContext({ from: '__root__' });
  const subscriber = useSubscriber();
  const announcer = useAnnouncer();
  const { show: showToast } = useToast();
  const [me, setMe] = useState<GetMeResult | null>(null);

  useEffect(() => {
    let cancelled = false;
    authClient.getMe().then(
      (found) => { if (!cancelled) setMe(found); },
      () => { if (!cancelled) showToast({ text: t('v2.compte.profileLoadError'), tone: 'error' }); },
    );
    return () => { cancelled = true; };
  }, [authClient, showToast]);

  const rename = async (pseudonym: string) => {
    await authClient.updateMe(pseudonym);
    await refresh();
  };
  const signOut = async (everywhere: boolean) => {
    try {
      await (everywhere ? authClient.logoutAll() : authClient.logout());
      await refresh();
      if (everywhere) announcer.say(t('v2.compte.logoutAllDone'));
    } catch {
      showToast({ text: t('v2.compte.logoutFailed'), tone: 'error' });
    }
  };
  const google = me?.providers.some(({ provider }) => provider === 'google');
  const waiting = (width: number) => <Skeleton tone="onCard" width={width} height={11} radius={6} />;

  return (
    <div className={page}>
      <div className={side}>
        <PseudonymCard displayName={displayName} subscriber={subscriber} onSave={rename} />
        <Group title={t('v2.compte.group.connexion')}>
          <SettingsRow icon={GoogleLogo} tone="ciel" label={t('v2.compte.google.label')} sub={!me ? waiting(90) : google ? t('v2.compte.google.connected') : t('v2.compte.google.disconnected')} />
          <SettingsRow icon={EnvelopeSimple} tone="ciel" label={t('v2.compte.email.label')} sub={me ? <>{me.email ?? t('v2.compte.email.empty')}<br />{t('v2.compte.email.note')}</> : waiting(140)} />
        </Group>
        {progressSyncService ? <Group title={t('v2.compte.group.progression')}><SyncRow service={progressSyncService} /></Group> : null}
        <ul className={settingsCard}>
          <SettingsRow icon={SignOut} tone="sable" label={t('common.logout')} onClick={() => void signOut(false)} chevron={false} />
          <SettingsRow icon={Devices} tone="sable" label={t('v2.compte.logoutAll')} sub={t('v2.compte.logoutAll.sub')} onClick={() => void signOut(true)} chevron={false} />
        </ul>
        <EraseData />
      </div>
      {billingClient ? (
        <div className={cx(side, below, subscriber && computerOnly)}>
          <AbonnementSection client={billingClient} />
          <ReceiptsSection client={billingClient} />
        </div>
      ) : null}
    </div>
  );
}

export function AccountScreen() {
  const { state } = useAuth();
  const { authClient } = useRouteContext({ from: '__root__' });
  return (
    <SkyPage title={t('v2.compte.title')} backTo="/reglages" wide>
      {state.status === 'loading' ? (
        <div className={side} data-live role="status" aria-busy="true" aria-label={t('v2.reglages.account.loading')}>
          <Skeleton tone="onCard" height={68} radius={22} />
          <Skeleton tone="onCard" height={162} radius={22} />
        </div>
      ) : state.status === 'authed' && authClient ? <Account authClient={authClient} displayName={state.whoami.displayName} /> : <div className={page}><GuestCard level={2} /></div>}
    </SkyPage>
  );
}
