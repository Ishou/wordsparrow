import { useState } from 'react';
import { Dialog } from '@ark-ui/react/dialog';
import { Portal } from '@ark-ui/react/portal';
import { css, cx } from 'styled-system/css';
import { useToast } from '@/ui/components/primitives';
import { focusable } from '@/ui/home/homeStyles';
import { t } from '@/ui/i18n';
import { rowPastWords } from '@/ui/page/pageStyles';

const scrim = css({ position: 'fixed', inset: 0, zIndex: 1000, bg: 'ws.scrim', animation: 'wsFade 180ms ease-out', '&[data-state="closed"]': { animation: 'wsFadeOut 180ms ease-out forwards' } });
const positioner = css({ position: 'fixed', inset: 0, zIndex: 1001, display: 'flex', alignItems: 'flex-end', justifyContent: 'center', lg: { alignItems: 'center' } });
const sheet = css({ width: '100%', maxWidth: '440px', padding: '26px 20px calc(20px + env(safe-area-inset-bottom))', borderRadius: '26px 26px 0 0', bg: 'ws.surface', color: 'ws.text', fontFamily: 'wsUi', outline: 'none', animation: 'wsSheetUp 260ms cubic-bezier(0.32,0.72,0,1)', '&[data-state="closed"]': { animation: 'wsSheetDown 260ms cubic-bezier(0.32,0.72,0,1) forwards' }, lg: { maxWidth: '400px', padding: '26px 24px 24px', borderRadius: '26px', animation: 'wsFade 150ms ease-out', '&[data-state="closed"]': { animation: 'wsFadeOut 150ms ease-out forwards' } } });
const title = css({ margin: 0, fontFamily: 'wsDisplay', fontSize: '24px', fontWeight: 'semibold', lineHeight: '30px' });
const text = css({ margin: '6px 0 20px', fontSize: '15px', fontWeight: 'bold', lineHeight: '21px', color: 'ws.textMuted' });
const buttons = cx(rowPastWords, css({ display: 'flex', gap: '10px' }));
const button = css({ flex: 1, minHeight: '54px', border: 0, borderRadius: '18px', fontFamily: 'wsUi', fontSize: '17px', fontWeight: 'black', cursor: 'pointer', _disabled: { cursor: 'progress', opacity: 0.8 } });
const cancel = css({ bg: 'ws.surfaceSoft', color: 'ws.text', '--veil': 'token(colors.ws.action)' });
const confirm = css({ bg: 'ws.action', color: 'ws.onAction' });

/** Asks before leaving a game; the server deletes one that its last player leaves. */
export function LeaveSheet({ open, alone, onClose, onConfirm }: {
  readonly open: boolean;
  readonly alone: boolean;
  readonly onClose: () => void;
  readonly onConfirm: () => Promise<void>;
}) {
  const [pending, setPending] = useState(false);
  const { show: showToast } = useToast();
  const leave = () => {
    setPending(true);
    onConfirm()
      .then(onClose, () => showToast({ text: t(alone ? 'lobby.delete.error' : 'lobby.leave.error'), tone: 'error' }))
      .finally(() => setPending(false));
  };
  return (
    <Dialog.Root open={open} role="alertdialog" closeOnInteractOutside onOpenChange={(d) => { if (!d.open && !pending) onClose(); }} lazyMount unmountOnExit>
      <Portal>
        <Dialog.Backdrop className={scrim} />
        <Dialog.Positioner className={positioner}>
          <Dialog.Content className={sheet}>
            <Dialog.Title className={title}>{t(alone ? 'lobby.leave.confirm.deleteTitle' : 'lobby.leave.confirm.leaveTitle')}</Dialog.Title>
            <Dialog.Description className={text}>{t(alone ? 'lobby.leave.confirm.deleteBody' : 'lobby.leave.confirm.leaveBody')}</Dialog.Description>
            <div className={buttons}>
              <button type="button" className={cx(button, cancel, focusable)} onClick={onClose} disabled={pending}>{t('lobby.leave.confirm.cancel')}</button>
              <button type="button" className={cx(button, confirm, focusable)} onClick={leave} disabled={pending} aria-busy={pending || undefined}>
                {pending ? t('lobby.leave.processing') : t(alone ? 'lobby.leave.confirm.delete' : 'lobby.leave.confirm.leave')}
              </button>
            </div>
          </Dialog.Content>
        </Dialog.Positioner>
      </Portal>
    </Dialog.Root>
  );
}
