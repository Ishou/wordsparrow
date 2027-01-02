import { useState } from 'react';
import { useRouteContext } from '@tanstack/react-router';
import { DownloadSimple, EnvelopeSimple, Flag, Info, Question, SignOut, SkipForward, SpeakerHigh, Star, User } from '@phosphor-icons/react';
import { css, cx } from 'styled-system/css';
import { Skeleton } from '@/design-system';
import type { ThemePreference, ThemeStore } from '@/application/session/ThemeStore';
import { t } from '@/ui/i18n';
import { changeSky } from '@/ui/lib/changeSky';
import { useTablet } from '@/ui/lib/display';
import { useInstallPrompt } from '@/ui/lib/useInstallPrompt';
import { useWaited } from '@/ui/lib/useWaited';
import { Ground } from '@/ui/page/Ground';
import { appears } from '@/ui/page/pageStyles';
import { SkyPage } from '@/ui/page/SkyPage';
import { HomeFooterLinks } from '@/ui/home/HomeFooterLinks';
import { useAuth } from '@/ui/components/auth';
import { useSubscriber } from '@/ui/components/billing';
import { useCapabilityGate } from '@/ui/v2/useCapabilityGate';
import { AmbienceTiles } from './AmbienceTiles';
import { DISPLAY_SETTINGS, DisplayRow } from './DisplayRow';
import { KeysTiles } from './KeysTiles';
import { MotionRow } from './MotionRow';
import { GuestCard, PlayerName } from './PlayerCard';
import { PseudonymCard } from './PseudonymCard';
import { PlayerStats } from './PlayerStats';
import { cardTitle, settingsCard, SettingsRow } from './SettingsRow';
import { SwitchRow } from './SwitchRow';
import { VibrationRow } from './VibrationRow';
import { useSignOut } from './useSignOut';

const page = css({ display: 'flex', flexDirection: 'column', gap: '18px', lg: { gap: '20px' } });
// The edge of the ground climbs over the gap above it.
const aboveGround = css({ paddingBottom: '18px' });
const columns = css({ display: 'flex', flexDirection: 'column', gap: '18px', lg: { display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', columnGap: '28px', rowGap: '20px', alignItems: 'start' } });
const links = css({ gridColumn: '1 / -1', '& a': { color: 'inherit' } });
const side = css({ display: 'flex', flexDirection: 'column', gap: '18px', minWidth: 0, lg: { gap: '20px' } });
// As tall as the guest's card, which most often takes its place.
const unknown = css({ position: 'relative', '& > [aria-hidden=true]:first-child': { visibility: 'hidden' } });
const overIt = css({ position: 'absolute', inset: 0 });
const srOnly = css({ srOnly: true });
const waiting = css({ marginBlock: '3.5px' });

function Ambience({ themeStore }: { readonly themeStore: ThemeStore }) {
  const [pref, setPref] = useState<ThemePreference>(() => themeStore.load());
  const change = (next: ThemePreference) => {
    setPref(next);
    changeSky(() => themeStore.set(next));
  };
  return <AmbienceTiles value={pref} onChange={change} />;
}

/** The player's page: who they are, their settings, their account, and the way to every text of the site. */
export function PlayerScreen() {
  const { state, refresh } = useAuth();
  const subscribed = useSubscriber();
  const signOut = useSignOut();
  const { canInstall, promptInstall } = useInstallPrompt();
  const { authClient, themeStore, soundStore, skipFilledStore, reducedMotionStore, displayStore, vibration, puzzleRepository, soloEntriesStore, customPuzzles, progressSyncService } = useRouteContext({ from: '__root__' });
  const rename = authClient && (async (pseudonym: string) => {
    await authClient.updateMe(pseudonym);
    await refresh({ sessionChanged: true });
  });
  const tablet = useTablet();
  const moderates = useCapabilityGate('admin:signalements') === 'allowed';
  const loading = state.status === 'loading';
  const subscriber = loading ? undefined : subscribed;
  const name = state.status === 'authed' ? state.whoami.displayName : loading ? state.lastName : null;
  const waited = useWaited(subscriber === undefined && name !== null);
  return (
    <SkyPage backTo="/" wide>
      {/* Left out of the prerendered page, which cannot know the player and would show a card of another height first. */}
      <div className={page} data-live>
        {name ? <div className={aboveGround}>{loading || !rename ? <PlayerName displayName={name} subscriber={subscriber} waited={waited} level={1} /> : <PseudonymCard displayName={name} subscriber={subscriber} waited={waited} level={1} onSave={rename} />}</div> : null}
        <Ground className={columns}>
          <div className={side}>
            {name ? (
              <PlayerStats {...{ puzzleRepository, soloEntriesStore, customPuzzles, progressSyncService }} />
            ) : name === undefined ? (
              <>
                <h1 className={srOnly}>{t('v2.reglages.title')}</h1>
                <div role="status" aria-busy="true" aria-label={t('v2.reglages.account.loading')} className={unknown}><div aria-hidden="true" inert><GuestCard level={2} /></div><Skeleton tone="onCard" height="100%" radius="var(--radii-ws-card)" className={overIt} /></div>
              </>
            ) : <GuestCard level={1} />}
            <section>
              <h2 className={cardTitle}>{t('v2.reglages.title')}</h2>
              <div className={settingsCard}>
                {themeStore ? <Ambience themeStore={themeStore} /> : null}
                {displayStore ? DISPLAY_SETTINGS.map((setting) => <DisplayRow key={setting} store={displayStore} setting={setting} />) : null}
                {displayStore && tablet ? <KeysTiles store={displayStore} /> : null}
                {soundStore ? <SwitchRow icon={SpeakerHigh} tone="ciel" store={soundStore} label={t('v2.reglages.sound.label')} /> : null}
                {vibration ? <VibrationRow vibration={vibration} /> : null}
                {skipFilledStore ? <SwitchRow icon={SkipForward} tone="vert" store={skipFilledStore} label={t('v2.reglages.grid.skipFilled.label')} sub={t('v2.reglages.grid.skipFilled.sub')} /> : null}
                {reducedMotionStore ? <MotionRow store={reducedMotionStore} /> : null}
              </div>
            </section>
          </div>
          <div className={side}>
            <ul className={settingsCard}>
              {name ? <SettingsRow icon={User} tone="rose" to="/compte" label={t('player.account')} sub={t('player.account.sub')} /> : null}
              <SettingsRow icon={Star} tone="or" to="/abonnement" label={t('player.subscription')} sub={subscriber === undefined && name !== null ? <Skeleton tone="onCard" width={130} height={11} radius={6} className={waiting} /> : <span className={cx(waited && appears)}>{subscriber ? t('player.subscription.manage') : t('player.subscription.offer')}</span>} />
              {moderates ? <SettingsRow icon={Flag} tone="rose" to="/signalements" label={t('player.reports')} /> : null}
              {name ? <SettingsRow icon={SignOut} tone="sable" onClick={() => void signOut(false)} label={t('common.logout')} chevron={false} /> : null}
            </ul>
            <nav aria-labelledby="player-texts">
              <h2 id="player-texts" className={cardTitle}>{t('player.texts')}</h2>
              <ul className={settingsCard}>
                <SettingsRow icon={Question} tone="sable" to="/aide" label={t('v2.reglages.help')} sub={t('player.help.sub')} />
                <SettingsRow icon={EnvelopeSimple} tone="sable" href="mailto:contact@wordsparrow.io" label={t('v2.reglages.help.contact')} sub="contact@wordsparrow.io" />
                <SettingsRow icon={Info} tone="sable" to="/a-propos" label={t('v2.reglages.about')} sub={t('player.about.sub')} />
              </ul>
            </nav>
            {canInstall ? (
              <ul className={settingsCard}>
                <SettingsRow icon={DownloadSimple} tone="rose" onClick={promptInstall} label={t('v2.reglages.install.label')} sub={t('v2.reglages.install.sub')} />
              </ul>
            ) : null}
          </div>
          <div className={links}><HomeFooterLinks onHome={false} /></div>
        </Ground>
      </div>
    </SkyPage>
  );
}
