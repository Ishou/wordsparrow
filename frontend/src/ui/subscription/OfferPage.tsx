import { useState, type ReactNode } from 'react';
import { Link } from '@tanstack/react-router';
import { LockSimple } from '@phosphor-icons/react';
import { css, cx } from 'styled-system/css';
import type { AuthClient } from '@/application/auth';
import { isGuestAsFarAsKnown, useOptionalAuth } from '@/ui/components/auth';
import { focusable } from '@/ui/home/homeStyles';
import { t } from '@/ui/i18n';
import { button, errorText, onSky, primary } from '@/ui/page/pageStyles';
import { ResultLayout, ResultLine } from '@/ui/page/ResultLayout';
import { SkyPage } from '@/ui/page/SkyPage';
import { SignInSheet } from '@/ui/v2/SignInSheet';

const failure = css({ margin: 0, textAlign: 'center' });
const lock = css({ display: 'inline-flex', alignItems: 'center', justifyContent: 'center', flex: 'none', width: '28px', height: '28px', borderRadius: '50%', bg: 'ws.marker', color: 'ws.onMarker' });

export interface OfferPageProps {
  readonly title: string;
  readonly text: string;
  readonly picture: ReactNode;
  /** What signing in leads to: the name of the page this one stands for, and what it is. */
  readonly signIn: { readonly title: string; readonly description: string };
  readonly authClient?: AuthClient;
  /** In place of the way to the subscription, for what is free with an account. */
  readonly actions?: (askSignIn: () => void) => ReactNode;
  readonly children?: ReactNode;
}

/** What a page shows to those it is not open to yet: what it brings, and the way in. */
export function OfferPage({ title, text, picture, signIn, authClient, actions, children }: OfferPageProps) {
  const auth = useOptionalAuth();
  const guest = auth?.state.status === 'anon' || isGuestAsFarAsKnown(auth?.state);
  // Someone known here whose session could not be checked may well have the subscription: they are not sold it again.
  const unsure = auth?.state.status === 'anon' && Boolean(auth.state.lastName);
  const [signingIn, setSigningIn] = useState(false);
  return (
    <SkyPage backTo="/" wide>
      <ResultLayout title={title} facts={<ResultLine>{text}</ResultLine>} picture={picture}>
        {actions ? actions(() => setSigningIn(true)) : unsure ? <CheckAgain check={auth.refresh} /> : (
          <>
            <Link to="/abonnement" className={cx(button, primary)}>
              <span className={lock} role="img" aria-label={t('home.modes.locked')}><LockSimple size={15} weight="bold" aria-hidden="true" /></span>
              {t('v2.abonnement.sheet.cta')}
            </Link>
            {guest ? <button type="button" className={cx(button, onSky, focusable)} onClick={() => setSigningIn(true)}>{t('v2.abonnement.haveAccount')}</button> : null}
          </>
        )}
        {children}
      </ResultLayout>
      <SignInSheet open={signingIn} authClient={authClient} onClose={() => setSigningIn(false)} {...signIn} />
    </SkyPage>
  );
}

function CheckAgain({ check }: { readonly check: () => Promise<void> }) {
  const [checking, setChecking] = useState(false);
  const again = async () => {
    if (checking) return;
    setChecking(true);
    await check();
    setChecking(false);
  };
  return (
    <>
      <p className={cx(errorText, failure)} role="alert">{t('error.api.network')}</p>
      <button type="button" className={cx(button, primary)} aria-busy={checking || undefined} aria-disabled={checking || undefined} onClick={() => void again()}>{t(checking ? 'common.loading' : 'common.retry')}</button>
    </>
  );
}
