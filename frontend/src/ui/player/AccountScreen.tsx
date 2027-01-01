import { useEffect, useState, type ReactNode } from 'react';
import { useRouteContext } from '@tanstack/react-router';
import { Devices, EnvelopeSimple, GoogleLogo } from '@phosphor-icons/react';
import { css, cx } from 'styled-system/css';
import { Skeleton } from '@/design-system';
import type { AuthClient, GetMeResult } from '@/application/auth';
import { useAuth } from '@/ui/components/auth';
import { useToast } from '@/ui/components/primitives';
import { t } from '@/ui/i18n';
import { useWaited } from '@/ui/lib/useWaited';
import { appears } from '@/ui/page/pageStyles';
import { SkyPage } from '@/ui/page/SkyPage';
import { EraseData } from './EraseData';
import { GuestCard } from './PlayerCard';
import { cardTitle, settingsCard, SettingsRow } from './SettingsRow';
import { SyncRow } from './SyncRow';
import { useSignOut } from './useSignOut';

const side = css({ display: 'flex', flexDirection: 'column', gap: '18px', minWidth: 0, lg: { gap: '20px' } });
const srOnly = css({ srOnly: true });
const value = css({ display: 'block' });
// With its bar, the height of one line of a row.
const waitingLine = css({ marginBlock: '3.5px' });

function Group({ title, children }: { readonly title: string; readonly children: ReactNode }) {
  return <section><h2 className={cardTitle}>{title}</h2><ul className={settingsCard}>{children}</ul></section>;
}

/** Without `authClient`, what it says of anyone, before the server has told who this is. */
function Account({ authClient }: { readonly authClient?: AuthClient }) {
  const { progressSyncService } = useRouteContext({ from: '__root__' });
  const signOut = useSignOut();
  const { show: showToast } = useToast();
  const [me, setMe] = useState<GetMeResult | null>(null);

  useEffect(() => {
    if (!authClient) return;
    let cancelled = false;
    authClient.getMe().then(
      (found) => { if (!cancelled) setMe(found); },
      () => { if (!cancelled) showToast({ text: t('v2.compte.profileLoadError'), tone: 'error' }); },
    );
    return () => { cancelled = true; };
  }, [authClient, showToast]);

  const waited = useWaited(!me);
  const google = me?.providers.some(({ provider }) => provider === 'google');
  const known = (width: number, words: ReactNode) => (me ? <span className={cx(value, waited && appears)}>{words}</span> : <Skeleton tone="onCard" width={width} height={11} radius={6} className={waitingLine} />);

  return (
    <div className={side} aria-busy={!authClient}>
      {authClient ? null : <p className={srOnly} role="status">{t('v2.reglages.account.loading')}</p>}
      <Group title={t('v2.compte.group.connexion')}>
        <SettingsRow icon={GoogleLogo} tone="ciel" label={t('v2.compte.google.label')} sub={known(90, google ? t('v2.compte.google.connected') : t('v2.compte.google.disconnected'))} />
        <SettingsRow icon={EnvelopeSimple} tone="ciel" label={t('v2.compte.email.label')} sub={<>{known(140, me?.email ?? t('v2.compte.email.empty'))}{t('v2.compte.email.note')}</>} />
        <SettingsRow icon={Devices} tone="sable" label={t('v2.compte.logoutAll')} sub={t('v2.compte.logoutAll.sub')} onClick={() => void signOut(true)} chevron={false} />
      </Group>
      {progressSyncService ? <Group title={t('v2.compte.group.progression')}><SyncRow service={progressSyncService} /></Group> : null}
      {authClient ? <EraseData /> : <Skeleton tone="onCard" height={54} radius="var(--radii-ws-control)" />}
    </div>
  );
}

export function AccountScreen() {
  const { state } = useAuth();
  const { authClient } = useRouteContext({ from: '__root__' });
  // Who was here last, as this browser remembers it: a guest, someone signed in, or nobody yet.
  const lastName = state.status === 'loading' ? state.lastName : undefined;
  return (
    <SkyPage title={t('v2.compte.title')} ends="groundThenGarden" gardenFrom="45em" backTo="/reglages">
      {typeof lastName === 'string' ? <Account /> : state.status === 'loading' && lastName === undefined ? (
        <div className={side} data-live role="status" aria-busy="true" aria-label={t('v2.reglages.account.loading')}>
          <Skeleton tone="onCard" height={239} radius="var(--radii-ws-card)" />
          <Skeleton tone="onCard" height={100} radius="var(--radii-ws-card)" />
        </div>
      ) : state.status === 'authed' && authClient ? <Account authClient={authClient} /> : <GuestCard level={2} />}
    </SkyPage>
  );
}
