import { useEffect, useRef, useState } from 'react';
import { css, cx } from 'styled-system/css';
import { useToast } from '@/ui/components/primitives';
import { focusable, sinks } from '@/ui/home/homeStyles';
import { t } from '@/ui/i18n';
import { rowPastWords } from '@/ui/page/pageStyles';
import { Sheet } from '@/ui/page/Sheet';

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
  const left = useRef(false);
  useEffect(() => { if (open) left.current = false; }, [open]);
  const { show: showToast } = useToast();
  const leave = () => {
    setPending(true);
    onConfirm()
      .then(() => { left.current = true; onClose(); }, () => showToast({ text: t(alone ? 'lobby.delete.error' : 'lobby.leave.error'), tone: 'error' }))
      .finally(() => setPending(false));
  };
  return (
    <Sheet
      open={open}
      onClose={() => { if (!pending) onClose(); }}
      // The button that opened the question goes with the row of the game.
      finalFocusEl={() => (left.current ? document.getElementById('main-content') : null)}
      role="alertdialog"
      title={t(alone ? 'lobby.leave.confirm.deleteTitle' : 'lobby.leave.confirm.leaveTitle')}
      description={t(alone ? 'lobby.leave.confirm.deleteBody' : 'lobby.leave.confirm.leaveBody')}
    >
      <div className={buttons}>
        <button type="button" className={cx(button, cancel, focusable, sinks)} onClick={onClose} disabled={pending}>{t('lobby.leave.confirm.cancel')}</button>
        <button type="button" className={cx(button, confirm, focusable, sinks)} onClick={leave} disabled={pending} aria-busy={pending || undefined}>
          {pending ? t('lobby.leave.processing') : t(alone ? 'lobby.leave.confirm.delete' : 'lobby.leave.confirm.leave')}
        </button>
      </div>
    </Sheet>
  );
}
