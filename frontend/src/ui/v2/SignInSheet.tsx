import { useEffect, useState, type ReactNode } from 'react';
import { Link } from '@tanstack/react-router';
import { CircleNotch, EnvelopeSimple, GoogleLogo } from '@phosphor-icons/react';
import { css, cx } from 'styled-system/css';
import { focusable } from '@/ui/home/homeStyles';
import { t } from '@/ui/i18n';
import { button, deep, quiet, textButton } from '@/ui/page/pageStyles';
import { addressOfThisPage } from '@/ui/play/openedDaily';
import { Sheet } from '@/ui/page/Sheet';
import type { AuthClient } from '@/application/auth';

const emailAuthEnabled = import.meta.env.VITE_FEATURE_EMAIL_AUTH === 'true';

const note = css({ margin: 0, fontSize: '14px', fontWeight: 'semibold', lineHeight: '20px', color: 'ws.textMuted' });
const noteLink = css({ fontWeight: 'black', color: 'ws.text', textDecoration: 'underline', textUnderlineOffset: '3px' });
const busy = css({ pointerEvents: 'none' });
const spin = css({ animation: 'wsSpin 0.7s linear infinite' });

export interface SignInSheetProps {
  readonly open: boolean;
  readonly authClient?: AuthClient;
  readonly onClose: () => void;
  readonly title: string;
  readonly description: ReactNode;
  readonly backdropTestId?: string;
  /** Where the focus goes back to, when what opened the sheet is gone. */
  readonly finalFocusEl?: () => HTMLElement | null;
}

// returnTo is computed as the sheet opens, so the sheet returns the player to whichever page opened it.
export function SignInSheet({ open, authClient, onClose, title, description, backdropTestId, finalFocusEl }: SignInSheetProps) {
  const [returnTo, setReturnTo] = useState('');
  const [returnPath, setReturnPath] = useState('/');
  const [redirecting, setRedirecting] = useState(false);
  useEffect(() => {
    if (!open) return;
    const path = addressOfThisPage();
    setReturnTo(window.location.origin + path);
    setReturnPath(path);
  }, [open]);
  const href = authClient && returnTo ? authClient.signInUrl('google', returnTo) : '#';
  const disabled = href === '#' || redirecting;
  return (
    <Sheet open={open} onClose={onClose} title={title} description={description} backdropTestId={backdropTestId} finalFocusEl={finalFocusEl}>
      {/* Anchor required: the browser must follow the 302 chain to accept the callback Set-Cookie. */}
      <a href={href} aria-disabled={disabled ? true : undefined} aria-busy={redirecting || !returnTo || undefined} className={cx(button, deep, redirecting && busy)} onClick={() => { if (href !== '#') setRedirecting(true); }}>
        {redirecting ? <CircleNotch size={21} weight="bold" aria-hidden="true" className={spin} /> : <GoogleLogo size={21} weight="bold" aria-hidden="true" />}
        {redirecting ? t('v2.signin.connecting') : t('v2.signin.google')}
      </a>
      {emailAuthEnabled ? (
        <Link to="/connexion" search={{ returnTo: returnPath }} className={cx(button, quiet)} onClick={onClose}>
          <EnvelopeSimple size={21} weight="bold" aria-hidden="true" />
          {t('v2.signin.emailLink')}
        </Link>
      ) : null}
      <p className={note}>{t('v2.signin.disclosure')}{' '}<Link to="/confidentialite" className={cx(noteLink, focusable)} onClick={onClose}>{t('home.legalNav.privacy')}</Link></p>
      <button type="button" className={textButton} onClick={onClose}>{t('common.later')}</button>
    </Sheet>
  );
}
