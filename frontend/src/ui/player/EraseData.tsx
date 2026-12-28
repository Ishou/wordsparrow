import { useState } from 'react';
import { Dialog } from '@ark-ui/react/dialog';
import { Portal } from '@ark-ui/react/portal';
import { useNavigate, useRouteContext } from '@tanstack/react-router';
import { css, cx } from 'styled-system/css';
import { t } from '@/ui/i18n';
import { button, danger, errorText, field, fieldLabel, quiet } from '@/ui/page/pageStyles';
import { useAuth } from '@/ui/components/auth';

const scrim = css({ position: 'fixed', inset: 0, zIndex: 1000, bg: 'ws.scrim', animation: 'wsFade 180ms ease-out' });
const positioner = css({ position: 'fixed', inset: 0, zIndex: 1001, display: 'flex', alignItems: 'flex-end', justifyContent: 'center', lg: { alignItems: 'center', padding: '24px' } });
const sheet = css({
  width: '100%', maxWidth: '520px', maxHeight: '100%', overflowY: 'auto', padding: '28px 22px calc(env(safe-area-inset-bottom) + 24px)', borderRadius: '28px 28px 0 0', bg: 'ws.surface', color: 'ws.text', fontFamily: 'wsUi', outline: 'none', animation: 'wsSheetUp 240ms cubic-bezier(0.32,0.72,0,1)',
  lg: { maxWidth: '440px', padding: '26px', borderRadius: '28px' }, _motionReduce: { animation: 'none' },
});
const heading = css({ margin: '0 0 8px', fontFamily: 'wsDisplay', fontSize: '23px', fontWeight: 'semibold', lineHeight: '28px' });
const text = css({ margin: '0 0 16px', fontSize: '16px', lineHeight: '24px' });
const actions = css({ display: 'flex', flexDirection: 'column', gap: '10px', marginTop: '20px' });

// Auth-only RGPD erasure; guests have no server account.
export function EraseData() {
  const { state, refresh } = useAuth();
  const { authClient } = useRouteContext({ from: '__root__' });
  const navigate = useNavigate();
  const [open, setOpen] = useState(false);
  const [typed, setTyped] = useState('');
  const [deleting, setDeleting] = useState(false);
  const [failed, setFailed] = useState(false);

  if (state.status !== 'authed') return null;
  const name = state.whoami.displayName;
  const canConfirm = typed.trim() === name && !deleting;

  const close = () => {
    if (deleting) return;
    setOpen(false);
    setTyped('');
    setFailed(false);
  };
  const confirm = async () => {
    if (!authClient || !canConfirm) return;
    setDeleting(true);
    setFailed(false);
    try {
      await authClient.deleteMe();
    } catch (cause) {
      console.warn('deleteMe failed', cause);
      setFailed(true);
      setDeleting(false);
      return;
    }
    try {
      await refresh();
    } catch {
      // Erase succeeded but the session refresh didn't: hard-navigate so no stale auth chrome survives.
      window.location.href = '/';
      return;
    }
    void navigate({ to: '/' });
  };

  return (
    <>
      <button type="button" className={cx(button, danger)} onClick={() => setOpen(true)}>
        {t('v2.erase.heading')}
      </button>
      <Dialog.Root open={open} onOpenChange={(d) => { if (!d.open) close(); }} modal closeOnEscape closeOnInteractOutside preventScroll>
        <Portal>
          <Dialog.Backdrop className={scrim} />
          <Dialog.Positioner className={positioner}>
            <Dialog.Content className={sheet}>
              <Dialog.Title className={heading}>{t('v2.erase.heading')}</Dialog.Title>
              <Dialog.Description className={text}>
                {t('v2.erase.desc.pre')}<strong>{name}</strong>{t('v2.erase.desc.post')}
              </Dialog.Description>
              <label className={fieldLabel} htmlFor="erase-pseudonym">{t('v2.erase.label')}</label>
              <input
                id="erase-pseudonym"
                className={field}
                value={typed}
                onChange={(e) => setTyped(e.target.value)}
                autoComplete="off"
                autoCapitalize="off"
                autoCorrect="off"
                spellCheck={false}
                disabled={deleting}
              />
              {failed ? <p role="alert" className={errorText}>{t('v2.erase.failed')}</p> : null}
              <div className={actions}>
                <button type="button" className={cx(button, danger)} onClick={() => void confirm()} disabled={!canConfirm}>
                  {deleting ? t('v2.erase.deleting') : t('v2.erase.confirm')}
                </button>
                <button type="button" className={cx(button, quiet)} onClick={close} disabled={deleting}>
                  {t('common.cancel')}
                </button>
              </div>
            </Dialog.Content>
          </Dialog.Positioner>
        </Portal>
      </Dialog.Root>
    </>
  );
}
