import { useEffect, useRef, useState } from 'react';
import { Link, useRouteContext } from '@tanstack/react-router';
import { ArrowsClockwise, Check, CircleNotch, Envelope, GoogleLogo, PencilSimple, SignOut, User, X } from '@phosphor-icons/react';
import { css, cx } from 'styled-system/css';
import { t } from '@/ui/i18n';
import { InvalidDisplayNameError, type GetMeResult } from '@/application/auth';
import { useAuth } from '@/ui/components/auth';
import { useToast } from '@/ui/components/primitives';
import { useSubscriber } from '@/ui/components/billing';
import { useAnnouncer } from '@/ui/components/a11y/Announcer';
import { Skeleton } from '@/design-system';
import { AppShell } from './AppShell';
import { BackHeader } from './BackHeader';
import { EraseData } from './EraseData';
import { SettingsRow } from './SettingsRow';
import { AbonnementSection } from './AbonnementSection';
import { ReceiptsSection } from './ReceiptsSection';

const title = css({ fontFamily: 'wsDisplay', fontWeight: 'semibold', fontSize: '26px', lineHeight: '1.1', color: 'ws.jadeInk', margin: '0 0 16px' });
const stack = css({ display: 'flex', flexDirection: 'column', gap: '16px' });

const hero = css({ display: 'flex', alignItems: 'center', gap: '13px', bg: 'ws.card', borderRadius: '18px', padding: '14px', boxShadow: '0 1px 2px rgba(33,75,64,0.05), 0 10px 22px rgba(33,75,64,0.08)' });
const avatar = css({ flex: 'none', width: '48px', height: '48px', borderRadius: '50%', bg: 'ws.sakuraDark', color: 'ws.onAction', display: 'flex', alignItems: 'center', justifyContent: 'center', fontFamily: 'wsDisplay', fontWeight: 'semibold', fontSize: '20px' });
const avatarAnon = css({ bg: 'ws.jade', color: 'ws.jadeInk' });
const heroMain = css({ flex: 1, minWidth: 0 });
const heroName = css({ fontFamily: 'wsDisplay', fontWeight: 'semibold', fontSize: '17px', color: 'ws.jadeInk', lineHeight: '1.15', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' });
const heroMeta = css({ fontFamily: 'wsUi', fontSize: '12px', fontWeight: 'bold', color: 'ws.khaki', opacity: 0.85, marginTop: '2px' });

const iconBtn = css({ flex: 'none', width: '38px', height: '38px', borderRadius: '50%', border: 'none', bg: 'ws.sable', color: 'ws.jadeInk', display: 'inline-flex', alignItems: 'center', justifyContent: 'center', cursor: 'pointer', _hover: { bg: 'ws.sableHover' }, _focusVisible: { outline: '3px solid token(colors.ws.sakuraRose)', outlineOffset: '2px' } });

const editRow = css({ display: 'flex', gap: '8px', alignItems: 'center' });
const nameInput = css({ flex: 1, minWidth: 0, height: '44px', borderRadius: '12px', border: '1.5px solid rgba(33,75,64,0.16)', _dark: { bg: 'ws.surfaceSoft', borderColor: 'ws.textMuted/60' }, bg: 'ws.card', paddingInline: '14px', fontFamily: 'wsDisplay', fontSize: '18px', fontWeight: 'semibold', color: 'ws.jadeInk', _focusVisible: { outline: '3px solid token(colors.ws.sakuraRose)', outlineOffset: '2px' } });
const saveBtn = css({ flex: 'none', width: '44px', height: '44px', borderRadius: '12px', border: 'none', bg: 'ws.sakuraDark', color: 'ws.onAction', display: 'inline-flex', alignItems: 'center', justifyContent: 'center', cursor: 'pointer', _hover: { bg: 'ws.sakura' }, _focusVisible: { outline: '3px solid token(colors.ws.sakuraRose)', outlineOffset: '2px' }, _disabled: { opacity: 0.45, cursor: 'not-allowed' } });
const cancelBtn = css({ flex: 'none', width: '44px', height: '44px', borderRadius: '12px', border: 'none', bg: 'ws.sable', color: 'ws.jadeInk', display: 'inline-flex', alignItems: 'center', justifyContent: 'center', cursor: 'pointer', _hover: { bg: 'ws.sableHover' }, _focusVisible: { outline: '3px solid token(colors.ws.sakuraRose)', outlineOffset: '2px' } });
const errText = css({ fontFamily: 'wsUi', fontSize: '13px', fontWeight: 'bold', color: 'ws.sakuraDark', marginTop: '8px' });

const groupLabel = css({ fontFamily: 'wsUi', fontSize: '11px', fontWeight: 'black', letterSpacing: '0.08em', textTransform: 'uppercase', color: 'ws.eyebrow', margin: '0 6px 7px' });
const card = css({ listStyle: 'none', margin: 0, padding: 0, bg: 'ws.card', borderRadius: '18px', overflow: 'hidden', boxShadow: '0 1px 2px rgba(33,75,64,0.05)' });
const dangerWrap = css({ marginTop: '6px' });

const signInCard = css({ bg: 'ws.card', borderRadius: '20px', padding: '22px', boxShadow: '0 1px 2px rgba(33,75,64,0.05), 0 12px 26px rgba(33,75,64,0.09)', textAlign: 'center' });
const signInLede = css({ fontFamily: 'wsUi', fontSize: '14px', fontWeight: 'semibold', color: 'ws.khaki', marginTop: '8px', marginBottom: '16px' });
const signInDisclosure = css({ fontFamily: 'wsUi', fontSize: '12px', fontWeight: 'semibold', color: 'ws.khaki', lineHeight: '1.45', marginTop: '14px', marginBottom: 0 });
const groupNote = css({ fontFamily: 'wsUi', fontSize: '12px', fontWeight: 'bold', color: 'ws.khaki', opacity: 0.9, margin: '7px 6px 0' });
const googleBtn = css({ display: 'inline-flex', alignItems: 'center', justifyContent: 'center', gap: '10px', width: '100%', height: '50px', borderRadius: '14px', bg: 'ws.jadeInk', color: 'ws.onJadeInk', fontFamily: 'wsUi', fontWeight: 'black', fontSize: '15px', textDecoration: 'none', cursor: 'pointer', transition: 'opacity 120ms', _focusVisible: { outline: '3px solid token(colors.ws.sakuraRose)', outlineOffset: '2px' } });
const spin = css({ animation: 'wsSpin 0.7s linear infinite' });
const srOnly = css({ srOnly: true });
const emailAuthLink = css({ display: 'inline-block', marginTop: '14px', fontFamily: 'wsUi', fontSize: '13px', fontWeight: 'bold', color: 'ws.jadeInk', textDecoration: 'underline', _focusVisible: { outline: '3px solid token(colors.ws.sakuraRose)', outlineOffset: '2px', borderRadius: '2px' } });

// Email-OTP sign-in surface (ADR-0091), off until the flag flips bright. Flag retirement: 2026-10-01.
const emailAuthEnabled = import.meta.env.VITE_FEATURE_EMAIL_AUTH === 'true';

type SyncState = 'idle' | 'syncing' | 'done' | 'error';
const SYNC_SUB: Record<SyncState, string> = {
  idle: t('v2.compte.sync.idle.sub'),
  syncing: t('v2.compte.sync.syncing.sub'),
  done: t('v2.compte.sync.done.sub'),
  error: t('v2.compte.sync.error.sub'),
};
const SYNC_ANNOUNCE: Record<SyncState, string> = {
  idle: '',
  syncing: t('v2.compte.sync.syncing.announce'),
  done: t('v2.compte.sync.done.announce'),
  error: t('v2.compte.sync.error.announce'),
};

function initialFor(name: string): string {
  return ([...name.trim()][0] ?? '?').toLocaleUpperCase('fr-FR');
}

function AuthedCompte() {
  const { state, refresh } = useAuth();
  const { authClient, progressSyncService, billingClient } = useRouteContext({ from: '__root__' });
  const subscriber = useSubscriber();
  const announcer = useAnnouncer();
  const [me, setMe] = useState<GetMeResult | null>(null);
  const [syncState, setSyncState] = useState<SyncState>('idle');
  const { show: showToast } = useToast();
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState('');
  const [saving, setSaving] = useState(false);
  const [nameError, setNameError] = useState<string | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!authClient) return;
    let cancelled = false;
    authClient.getMe().then((r) => { if (!cancelled) setMe(r); }).catch(() => {
      if (!cancelled) showToast({ text: t('v2.compte.profileLoadError'), tone: 'error' });
    });
    return () => { cancelled = true; };
  }, [authClient, showToast]);
  useEffect(() => { if (editing) inputRef.current?.focus(); }, [editing]);

  // displayName is live in auth state even before getMe resolves.
  const name = state.status === 'authed' ? state.whoami.displayName : '';
  const google = me?.providers.find((p) => p.provider === 'google');

  const startEdit = () => { setDraft(name); setNameError(null); setEditing(true); };
  const cancelEdit = () => { if (!saving) { setEditing(false); setNameError(null); } };
  const save = async () => {
    if (!authClient) return;
    const value = draft.trim();
    if (value === name) { setEditing(false); return; }
    setSaving(true);
    setNameError(null);
    try {
      await authClient.updateMe(value);
      const fresh = await authClient.getMe();
      setMe(fresh);
      await refresh();
      setEditing(false);
    } catch (cause) {
      setNameError(cause instanceof InvalidDisplayNameError ? t('v2.compte.name.invalid') : t('v2.compte.name.updateFailed'));
    } finally {
      setSaving(false);
    }
  };
  const logout = async () => {
    if (!authClient) return;
    try {
      await authClient.logout();
      await refresh();
    } catch (cause) {
      console.warn('logout failed', cause);
    }
  };
  const logoutAll = async () => {
    if (!authClient) return;
    try {
      await authClient.logoutAll();
      await refresh();
      announcer.say(t('v2.compte.logoutAllDone'));
    } catch (cause) {
      console.warn('logout-all failed', cause);
    }
  };
  const sync = async () => {
    if (!progressSyncService || syncState === 'syncing') return;
    setSyncState('syncing');
    try {
      await progressSyncService.sync({ full: true });
      setSyncState('done');
    } catch {
      setSyncState('error');
    }
  };

  return (
    <div className={stack}>
      <section className={hero}>
        <span className={avatar} aria-hidden="true">{initialFor(name)}</span>
        <div className={heroMain}>
          {editing ? (
            <div className={editRow}>
              <input
                ref={inputRef}
                className={nameInput}
                value={draft}
                onChange={(e) => setDraft(e.target.value)}
                onKeyDown={(e) => { if (e.key === 'Enter') void save(); if (e.key === 'Escape') cancelEdit(); }}
                maxLength={40}
                autoComplete="off"
                aria-label={t('v2.compte.aria.pseudonym')}
                disabled={saving}
              />
              <button type="button" className={saveBtn} onClick={() => void save()} disabled={saving || draft.trim().length === 0} aria-label={t('common.save')}>
                <Check size={20} weight="bold" aria-hidden="true" />
              </button>
              <button type="button" className={cancelBtn} onClick={cancelEdit} disabled={saving} aria-label={t('common.cancel')}>
                <X size={20} weight="bold" aria-hidden="true" />
              </button>
            </div>
          ) : (
            <div className={editRow}>
              <div className={heroMain}>
                <div className={heroName}>{name}</div>
                {/* Subscriber flag is synchronous from the identity session (ADR-0080); no skeleton needed. */}
                <div className={heroMeta}>{subscriber ? t('v2.compte.meta.subscribed') : t('v2.compte.meta.connected')}</div>
              </div>
              <button type="button" className={iconBtn} onClick={startEdit} aria-label={t('v2.compte.aria.editPseudonym')}>
                <PencilSimple size={18} weight="bold" aria-hidden="true" />
              </button>
            </div>
          )}
        </div>
      </section>
      {nameError ? <p className={errText} role="alert">{nameError}</p> : null}

      {billingClient ? <AbonnementSection client={billingClient} /> : null}

      {billingClient ? <ReceiptsSection client={billingClient} /> : null}

      <nav aria-label={t('v2.compte.group.facturation')}>
        <div className={groupLabel}>{t('v2.compte.group.facturation')}</div>
        <ul className={card}>
          <SettingsRow
            icon={Envelope}
            label={t('v2.compte.email.label')}
            sub={me ? (me.email ?? t('v2.compte.email.empty')) : <Skeleton tone="onCard" width={140} height={11} radius={6} />}
            last
          />
        </ul>
        <p className={groupNote}>{t('v2.compte.email.note')}</p>
      </nav>

      {progressSyncService ? (
        <nav aria-label={t('v2.compte.group.progression')}>
          <div className={groupLabel}>{t('v2.compte.group.progression')}</div>
          <ul className={card}>
            <SettingsRow
              icon={ArrowsClockwise}
              label={t('v2.compte.sync.action')}
              sub={SYNC_SUB[syncState]}
              onClick={() => void sync()}
              chevron={false}
              last
            />
          </ul>
          <p role="status" aria-live="polite" className={srOnly}>{SYNC_ANNOUNCE[syncState]}</p>
        </nav>
      ) : null}

      <nav aria-label={t('v2.compte.group.connexion')}>
        <div className={groupLabel}>{t('v2.compte.group.connexion')}</div>
        <ul className={card}>
          <SettingsRow
            icon={GoogleLogo}
            label={t('v2.compte.google.label')}
            sub={me ? (google ? t('v2.compte.google.connected') : t('v2.compte.google.disconnected')) : <Skeleton tone="onCard" width={90} height={11} radius={6} />}
          />
          <SettingsRow icon={SignOut} label={t('common.logout')} onClick={() => void logout()} />
          <SettingsRow icon={SignOut} label={t('v2.compte.logoutAll')} onClick={() => void logoutAll()} last />
        </ul>
      </nav>

      <nav aria-label={t('v2.compte.group.dataAria')} className={dangerWrap}>
        <div className={groupLabel}>{t('v2.compte.group.data')}</div>
        <EraseData />
      </nav>
    </div>
  );
}

function SignInPrompt() {
  const { authClient } = useRouteContext({ from: '__root__' });
  const [returnTo, setReturnTo] = useState('');
  const [returnPath, setReturnPath] = useState('/compte');
  const [redirecting, setRedirecting] = useState(false);
  useEffect(() => {
    setReturnTo(window.location.href);
    setReturnPath(window.location.pathname + window.location.search);
  }, []);
  const href = authClient && returnTo ? authClient.signInUrl('google', returnTo) : '#';
  const disabled = href === '#' || redirecting;
  return (
    <div className={stack}>
      <div className={signInCard}>
        <span className={cx(avatar, avatarAnon)} aria-hidden="true" style={{ margin: '0 auto' }}>
          <User size={28} weight="bold" />
        </span>
        <p className={signInLede}>{t('v2.compte.signIn.lede')}</p>
        {/* Anchor required: the browser must follow the 302 chain to accept Set-Cookie. */}
        <a
          href={href}
          aria-disabled={disabled ? true : undefined}
          aria-busy={redirecting || undefined}
          className={googleBtn}
          style={redirecting ? { pointerEvents: 'none', opacity: 0.85 } : undefined}
          onClick={() => { if (href !== '#') setRedirecting(true); }}
        >
          {redirecting ? (
            <>
              <CircleNotch size={20} weight="bold" aria-hidden="true" className={spin} />
              {t('v2.compte.signIn.connecting')}
            </>
          ) : (
            <>
              <GoogleLogo size={20} weight="bold" aria-hidden="true" />
              {t('v2.compte.signIn.google')}
            </>
          )}
        </a>
        {emailAuthEnabled ? (
          <Link to="/connexion" search={{ returnTo: returnPath }} className={emailAuthLink}>
            {t('v2.compte.signIn.emailLink')}
          </Link>
        ) : null}
        <p className={signInDisclosure}>
          {t('v2.compte.signIn.disclosure')}
        </p>
      </div>
    </div>
  );
}

export function CompteScreen() {
  const { state } = useAuth();
  return (
    <AppShell variant="flow" topBar={<BackHeader to="/reglages" />} backTo="/reglages">
      <h1 className={title}>{t('v2.compte.title')}</h1>
      {state.status === 'loading' ? (
        <div className={stack}>
          <Skeleton tone="onCard" width="100%" height={98} radius={20} />
          <Skeleton tone="onCard" width="100%" height={120} radius={16} />
        </div>
      ) : state.status === 'authed' ? (
        <AuthedCompte />
      ) : (
        <SignInPrompt />
      )}
    </AppShell>
  );
}
