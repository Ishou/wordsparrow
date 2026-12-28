import { useState } from 'react';
import { useNavigate, useRouteContext } from '@tanstack/react-router';
import { CircleNotch } from '@phosphor-icons/react';
import { css, cx } from 'styled-system/css';
import { t } from '@/ui/i18n';
import { useAuth } from '@/ui/components/auth';
import { useAnnouncer } from '@/ui/components/a11y/Announcer';
import { OtpCodeInput } from '@/ui/components/primitives/OtpCodeInput';
import { button, errorText, field, fieldLabel, pastWords, primary, textButton } from '@/ui/page/pageStyles';
import { SkyPage } from '@/ui/page/SkyPage';
import { cardPastWords } from '@/ui/home/homeStyles';
import { plainCard } from '@/ui/player/SettingsRow';

const card = cx(plainCard, pastWords, css({ display: 'flex', flexDirection: 'column', gap: '18px', padding: '20px' }));
const text = css({ margin: 0, fontSize: '16.5px', lineHeight: '25px', overflowWrap: 'anywhere' });
const links = css({ display: 'flex', flexDirection: 'column', gap: '4px' });
const spin = css({ animation: 'wsSpin 0.7s linear infinite' });

const COOLDOWN_COPY = t('v2.connexion.error.cooldown');
const INVALID_EMAIL_COPY = t('v2.connexion.error.invalidEmail');
const SEND_FAILED_COPY = t('v2.connexion.error.sendFailed');
const VERIFY_FAILED_COPY = t('v2.connexion.error.verifyFailed');
const CODE_INVALID_COPY = t('v2.connexion.error.codeInvalid');

export interface ConnexionScreenProps {
  // `?returnTo=` destination once authenticated; defaults to home at the route boundary.
  readonly returnTo: string;
}

type Step = 'email' | 'code';

export function ConnexionScreen({ returnTo }: ConnexionScreenProps) {
  const { authClient } = useRouteContext({ from: '__root__' });
  const { refresh } = useAuth();
  const { say } = useAnnouncer();
  const navigate = useNavigate();

  const [step, setStep] = useState<Step>('email');
  const [email, setEmail] = useState('');
  const [sending, setSending] = useState(false);
  const [emailError, setEmailError] = useState<string | null>(null);
  const [code, setCode] = useState('');
  const [verifying, setVerifying] = useState(false);
  const [codeError, setCodeError] = useState<string | null>(null);
  const [refused, setRefused] = useState(0);

  const sendCode = async () => {
    if (!authClient || sending || email.trim().length === 0) return;
    setSending(true);
    setEmailError(null);
    try {
      const result = await authClient.startEmailOtp(email.trim());
      if (result === 'sent') {
        setStep('code');
        setCode('');
        setCodeError(null);
        say(t('v2.connexion.sr.codeSent'));
      } else if (result === 'rate_limited') {
        setEmailError(COOLDOWN_COPY);
        say(COOLDOWN_COPY, { assertive: true });
      } else {
        setEmailError(INVALID_EMAIL_COPY);
        say(INVALID_EMAIL_COPY, { assertive: true });
      }
    } catch {
      setEmailError(SEND_FAILED_COPY);
      say(SEND_FAILED_COPY, { assertive: true });
    } finally {
      setSending(false);
    }
  };

  const submitEmail = (event: React.FormEvent) => {
    event.preventDefault();
    void sendCode();
  };

  const verify = async (fullCode: string) => {
    if (!authClient || verifying) return;
    setVerifying(true);
    setCodeError(null);
    try {
      const result = await authClient.verifyEmailOtp(email.trim(), fullCode);
      if (result === 'ok') {
        await refresh();
        say(t('v2.connexion.sr.success'));
        void navigate({ to: returnTo });
      } else {
        setCodeError(CODE_INVALID_COPY);
        setRefused((n) => n + 1);
        setCode('');
        say(CODE_INVALID_COPY, { assertive: true });
      }
    } catch {
      setCodeError(VERIFY_FAILED_COPY);
      say(VERIFY_FAILED_COPY, { assertive: true });
    } finally {
      setVerifying(false);
    }
  };

  const onCodeChange = (next: string) => {
    setCode(next);
    if (codeError) setCodeError(null);
    if (next.length === 6) void verify(next);
  };

  return (
    <SkyPage title={step === 'email' ? t('v2.connexion.title') : t('v2.connexion.code.title')} backTo="/">
      {step === 'email' ? (
        <form className={card} onSubmit={submitEmail} noValidate>
          <p className={text}>{t('v2.connexion.lede')}</p>
          <div>
            <label className={fieldLabel} htmlFor="connexion-email">{t('v2.connexion.emailLabel')}</label>
            <input
              id="connexion-email"
              className={field}
              type="email"
              inputMode="email"
              autoComplete="email"
              autoFocus
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder={t('v2.connexion.emailPlaceholder')}
              disabled={sending}
              aria-invalid={emailError !== null || undefined}
              aria-describedby={emailError ? 'connexion-email-error' : undefined}
            />
            {emailError ? <p id="connexion-email-error" className={errorText} role="alert">{emailError}</p> : null}
          </div>
          <button type="submit" className={cx(button, primary)} disabled={sending || email.trim().length === 0} aria-busy={sending || undefined}>
            {sending ? <CircleNotch size={21} weight="bold" aria-hidden="true" className={spin} /> : null}
            {sending ? t('v2.connexion.sending') : t('v2.connexion.submit')}
          </button>
        </form>
      ) : (
        <div className={card}>
          <p className={text}>{t('v2.connexion.code.ledePre')}<strong>{email.trim()}</strong>{t('v2.connexion.code.ledePost')}</p>
          {/* A new key per refusal: the slots were disabled while checking, so the focus is given back to the first. */}
          <div className={cardPastWords}>
            <OtpCodeInput
              key={refused}
              autoFocus
              label={t('v2.connexion.otpLabel')}
              value={code}
              onValueChange={onCodeChange}
              disabled={verifying}
              invalid={codeError != null}
              errorText={codeError ?? undefined}
            />
          </div>
          <div className={links}>
            <button type="button" className={textButton} onClick={() => void sendCode()} disabled={sending}>{t('v2.connexion.resend')}</button>
            <button type="button" className={textButton} onClick={() => { setStep('email'); setCode(''); setCodeError(null); }} disabled={verifying}>{t('v2.connexion.editEmail')}</button>
          </div>
          {emailError ? <p className={errorText} role="alert">{emailError}</p> : null}
        </div>
      )}
    </SkyPage>
  );
}
