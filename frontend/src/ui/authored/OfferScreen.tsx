import { useState } from 'react';
import { Link } from '@tanstack/react-router';
import { LockSimple } from '@phosphor-icons/react';
import { css, cx } from 'styled-system/css';
import type { AuthoredDrafts, AuthoredPuzzles } from '@/application';
import type { AuthClient } from '@/application/auth';
import { useOptionalAuth } from '@/ui/components/auth';
import { focusable } from '@/ui/home/homeStyles';
import { t } from '@/ui/i18n';
import { GridPicture } from '@/ui/page/GridPicture';
import { button, onSky, primary } from '@/ui/page/pageStyles';
import { ResultLayout, ResultLine } from '@/ui/page/ResultLayout';
import { SkyPage } from '@/ui/page/SkyPage';
import { SignInSheet } from '@/ui/v2/SignInSheet';
import { EXAMPLE } from './example';
import { MyGridsRow } from './MyGridsRow';
import { usePlayerId } from './usePlayerId';

const lock = css({ display: 'inline-flex', alignItems: 'center', justifyContent: 'center', flex: 'none', width: '28px', height: '28px', borderRadius: '50%', bg: 'ws.marker', color: 'ws.onMarker' });

export interface OfferScreenProps {
  readonly authoredPuzzles?: AuthoredPuzzles;
  readonly authoredDrafts?: AuthoredDrafts;
  readonly authClient?: AuthClient;
}

/** What a player without the subscription sees: a grid already made, and the usual way to the offer. */
export function OfferScreen({ authoredPuzzles, authoredDrafts, authClient }: OfferScreenProps) {
  const guest = useOptionalAuth()?.state.status === 'anon';
  const player = usePlayerId();
  const kept = (player !== undefined && authoredDrafts?.load(player)?.entries.length) || 0;
  const [signingIn, setSigningIn] = useState(false);
  return (
    <SkyPage backTo="/" wide>
      <ResultLayout title={t('authored.offer.title')} facts={<ResultLine>{kept > 0 ? t('authored.offer.kept', { count: kept }) : t('authored.offer.text')}</ResultLine>} picture={<GridPicture {...EXAMPLE} />}>
        <Link to="/abonnement" className={cx(button, primary)}>
          <span className={lock} role="img" aria-label={t('home.modes.locked')}><LockSimple size={15} weight="bold" aria-hidden="true" /></span>
          {t('authored.offer.cta')}
        </Link>
        {guest ? <button type="button" className={cx(button, onSky, focusable)} onClick={() => setSigningIn(true)}>{t('authored.offer.signIn')}</button> : null}
        <MyGridsRow authoredPuzzles={authoredPuzzles} />
      </ResultLayout>
      <SignInSheet open={signingIn} authClient={authClient} onClose={() => setSigningIn(false)} title={t('authored.title')} description={t('authored.offer.text')} />
    </SkyPage>
  );
}
