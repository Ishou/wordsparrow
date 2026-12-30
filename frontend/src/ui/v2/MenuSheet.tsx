import { useState } from 'react';
import { Dialog } from '@ark-ui/react/dialog';
import { Portal } from '@ark-ui/react/portal';
import { Link, useNavigate, useRouteContext } from '@tanstack/react-router';
import { User, Gear, Flag, CaretRight, SignOut, type Icon } from '@phosphor-icons/react';
import { css, cx } from 'styled-system/css';
import { t } from '@/ui/i18n';
import { useAuth } from '@/ui/components/auth';
import { useCapabilityGate } from '@/ui/v2/useCapabilityGate';
import { useBackDismiss } from '@/ui/lib/useBackDismiss';
import { SignInSheet } from './SignInSheet';

// Lighter than under a sheet: a small panel hangs from its button, it does not take the page over.
const scrim = css({ position: 'fixed', inset: 0, zIndex: 1000, bg: 'rgba(15,33,28,0.16)', animation: 'wsFade token(durations.passage) token(easings.arrive)', '&[data-state="closed"]': { animation: 'wsFadeOut token(durations.geste) token(easings.part) forwards' } });
const positioner = css({ position: 'fixed', inset: 0, zIndex: 1001, display: 'flex', alignItems: 'flex-start', justifyContent: 'flex-end', paddingTop: '72px', paddingRight: 'max(24px, calc((100vw - 1140px) / 2))' });
const panel = css({
  width: '100%', maxWidth: '290px', padding: '10px 10px 12px', borderRadius: '18px', bg: 'ws.card', boxShadow: '0 16px 44px rgba(20,40,34,0.22)', fontFamily: 'wsUi', outline: 'none',
  animation: 'wsFade token(durations.passage) token(easings.arrive)', '&[data-state="closed"]': { animation: 'wsFadeOut token(durations.geste) token(easings.part) forwards' },
});

const head = css({ display: 'flex', alignItems: 'center', gap: '12px', width: '100%', textAlign: 'left', padding: '8px', borderRadius: '13px' });
const headLink = css({ textDecoration: 'none', cursor: 'pointer', transition: 'background-color 120ms', _hover: { bg: 'ws.sable' }, _focusVisible: { outline: '3px solid token(colors.ws.sakuraRose)', outlineOffset: '-2px' } });
// Standalone separator so the rounded hover above never clips it.
const headDivider = css({ display: 'block', height: '1px', bg: 'ws.hairline', margin: '6px 4px' });
const headChevron = css({ marginLeft: 'auto', flex: 'none', color: 'ws.khaki', opacity: 0.5, display: 'flex' });
const headAvatar = css({ flex: 'none', width: '44px', height: '44px', borderRadius: '50%', bg: 'ws.sakuraDark', color: 'ws.onAction', display: 'flex', alignItems: 'center', justifyContent: 'center', fontFamily: 'wsDisplay', fontWeight: 'semibold', fontSize: '18px' });
const headName = css({ fontFamily: 'wsDisplay', fontWeight: 'semibold', fontSize: '17px', color: 'ws.jadeInk' });
const headSub = css({ fontFamily: 'wsUi', fontSize: '11px', fontWeight: 'bold', color: 'ws.khaki', opacity: 0.85, marginTop: '2px' });

const list = css({ listStyle: 'none', display: 'flex', flexDirection: 'column', gap: '0', padding: 0, margin: 0 });
const rowBase = {
  display: 'flex',
  alignItems: 'center',
  gap: '12px',
  width: '100%',
  minHeight: '48px',
  padding: '10px 8px',
  borderRadius: '13px',
  textAlign: 'left' as const,
  fontFamily: 'wsUi',
  border: 'none',
  background: 'transparent',
};
const rowActive = css({ ...rowBase, textDecoration: 'none', cursor: 'pointer', _hover: { bg: 'ws.sable' }, _focusVisible: { outline: '3px solid token(colors.ws.sakuraRose)', outlineOffset: '2px' } });

const tile = css({ flex: 'none', width: '34px', height: '34px', borderRadius: '10px', bg: 'ws.jade', display: 'flex', alignItems: 'center', justifyContent: 'center', color: 'ws.jadeInk' });
const tileSoft = css({ bg: 'ws.sakuraBlush', color: 'ws.sakuraDark' });

const labelWrap = css({ display: 'flex', flexDirection: 'column', minWidth: 0 });
const label = css({ fontSize: '15px', fontWeight: 'bold', color: 'ws.jadeInk' });
const chevron = css({ marginLeft: 'auto', flex: 'none', color: 'ws.khaki', opacity: 0.5, display: 'flex' });
const srTitle = css({ position: 'absolute', width: '1px', height: '1px', padding: 0, margin: '-1px', overflow: 'hidden', clip: 'rect(0,0,0,0)', whiteSpace: 'nowrap', border: 0 });

function Tile({ icon: I, soft }: { readonly icon: Icon; readonly soft?: boolean }) {
  return (
    <span className={soft ? cx(tile, tileSoft) : tile}>
      <I size={18} weight="bold" aria-hidden="true" />
    </span>
  );
}


export interface MenuSheetProps {
  readonly open: boolean;
  readonly onClose: () => void;
  readonly streak?: number;
}

export function MenuSheet({ open, onClose, streak }: MenuSheetProps) {
  const navigate = useNavigate();
  useBackDismiss(open, onClose);
  const goReglages = () => {
    navigate({ to: '/reglages' });
  };
  const goSignalements = () => {
    navigate({ to: '/signalements' });
  };

  // Render-only, no-flash gate: the row appears only once the capability is confirmed, never during loading/denied (ADR-0108).
  const signalementsGate = useCapabilityGate('admin:signalements');

  const { state, refresh } = useAuth();
  const { authClient, homeMemory } = useRouteContext({ from: '__root__' });
  const authed = state.status === 'authed';
  const displayName = authed ? state.whoami.displayName : t('v2.menu.guest');
  const initial = authed ? displayName.trim()[0]?.toUpperCase() ?? '?' : null;
  const subline =
    streak != null && streak >= 1
      ? t('v2.menu.subline.streak', { streak })
      : authed
        ? t('v2.menu.subline.connected')
        : t('v2.menu.subline.noAccount');
  const [signInOpen, setSignInOpen] = useState(false);
  const openSignIn = () => {
    onClose();
    setSignInOpen(true);
  };
  const headContent = (
    <>
      <span className={headAvatar} aria-hidden="true">
        {authed ? initial : <User size={22} weight="bold" />}
      </span>
      <div>
        <div className={headName}>{displayName}</div>
        <div className={headSub}>{subline}</div>
      </div>
      <span className={headChevron}>
        <CaretRight size={18} weight="bold" aria-hidden="true" />
      </span>
    </>
  );
  const handleLogout = async () => {
    if (!authClient) return;
    onClose();
    try {
      await authClient.logout();
      homeMemory?.clear();
      await refresh({ sessionChanged: true });
      void navigate({ to: '/' });
    } catch (cause) {
      console.warn('logout failed', cause);
    }
  };

  return (
    <>
    <Dialog.Root open={open} onOpenChange={(d) => { if (!d.open) onClose(); }} modal closeOnInteractOutside closeOnEscape preventScroll>
      <Portal>
        <Dialog.Backdrop className={scrim} data-testid="menu-sheet-backdrop" />
        <Dialog.Positioner className={positioner}>
          <Dialog.Content className={panel}>
            <Dialog.Title className={srTitle}>{t('v2.menu.dialogTitle')}</Dialog.Title>
            {authed ? (
              <Link to="/compte" className={cx(head, headLink)}>
                {headContent}
              </Link>
            ) : (
              // A guest signs in on the page they were playing, so the sheet's returnTo is that page and not /compte.
              <button type="button" className={cx(head, headLink)} onClick={openSignIn}>
                {headContent}
              </button>
            )}

            <span className={headDivider} aria-hidden="true" />

            <nav aria-label={t('v2.menu.navAria')}>
              <ul className={list}>
                <li>
                  <button type="button" className={rowActive} onClick={goReglages}>
                    <Tile icon={Gear} soft />
                    <span className={labelWrap}>
                      <span className={label}>{t('v2.menu.reglages')}</span>
                    </span>
                    <span className={chevron}>
                      <CaretRight size={18} weight="bold" aria-hidden="true" />
                    </span>
                  </button>
                </li>
                {signalementsGate === 'allowed' ? (
                  <li>
                    <button type="button" className={rowActive} onClick={goSignalements}>
                      <Tile icon={Flag} soft />
                      <span className={labelWrap}>
                        <span className={label}>{t('v2.menu.signalements')}</span>
                      </span>
                      <span className={chevron}>
                        <CaretRight size={18} weight="bold" aria-hidden="true" />
                      </span>
                    </button>
                  </li>
                ) : null}
                {authed ? (
                  <li>
                    <button type="button" className={rowActive} onClick={() => { void handleLogout(); }}>
                      <Tile icon={SignOut} soft />
                      <span className={labelWrap}>
                        <span className={label}>{t('common.logout')}</span>
                      </span>
                      <span className={chevron}>
                        <CaretRight size={18} weight="bold" aria-hidden="true" />
                      </span>
                    </button>
                  </li>
                ) : null}
              </ul>
            </nav>
          </Dialog.Content>
        </Dialog.Positioner>
      </Portal>
    </Dialog.Root>
    <SignInSheet
      open={signInOpen}
      authClient={authClient}
      onClose={() => setSignInOpen(false)}
      title={t('v2.signin.account.title')}
      description={t('v2.signin.account.description')}
    />
    </>
  );
}
