import { useState } from 'react';
import { useNavigate, useRouteContext } from '@tanstack/react-router';
import { cx } from 'styled-system/css';
import { t } from '@/ui/i18n';
import { button, danger, errorText, field, fieldLabel, quiet } from '@/ui/page/pageStyles';
import { PlainField } from '@/ui/page/PlainField';
import { Sheet } from '@/ui/page/Sheet';
import { useAuth } from '@/ui/components/auth';

// Auth-only RGPD erasure; guests have no server account.
export function EraseData() {
  const { state, refresh } = useAuth();
  const { authClient, audienceChoice, authoredDrafts } = useRouteContext({ from: '__root__' });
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
    audienceChoice?.eraseKept();
    authoredDrafts?.clear(state.whoami.userId);
    try {
      await refresh({ sessionChanged: true });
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
        {t('v2.erase.title')}
      </button>
      <Sheet
        open={open}
        onClose={close}
        title={t('v2.erase.heading')}
        description={<>{t('v2.erase.desc.pre')}<strong>{name}</strong>{t('v2.erase.desc.post')}</>}
      >
        <div>
          <label className={fieldLabel} htmlFor="erase-pseudonym">{t('v2.erase.label')}</label>
          <PlainField id="erase-pseudonym" className={field} value={typed} onChange={(e) => setTyped(e.target.value)} autoCapitalize="off" autoCorrect="off" spellCheck={false} disabled={deleting} />
          {failed ? <p role="alert" className={errorText}>{t('v2.erase.failed')}</p> : null}
        </div>
        <button type="button" className={cx(button, danger)} onClick={() => void confirm()} disabled={!canConfirm} aria-busy={deleting || undefined}>
          {deleting ? t('v2.erase.deleting') : t('v2.erase.confirm')}
        </button>
        <button type="button" className={cx(button, quiet)} onClick={close} disabled={deleting} aria-busy={deleting || undefined}>{t('common.cancel')}</button>
      </Sheet>
    </>
  );
}
