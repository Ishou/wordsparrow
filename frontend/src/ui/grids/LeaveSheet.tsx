import { useCallback, useEffect, useRef, useState, type RefObject } from 'react';
import { css, cx } from 'styled-system/css';
import { wordsNotReady } from '@/design-system/notReady';
import { useToast } from '@/ui/components/primitives';
import { focusable, sinks } from '@/ui/home/homeStyles';
import { t } from '@/ui/i18n';
import { rowPastWords } from '@/ui/page/pageStyles';
import { Sheet } from '@/ui/page/Sheet';

const buttons = cx(rowPastWords, css({ display: 'flex', gap: '10px' }));
const button = cx(css({ flex: 1, minHeight: '54px', border: 0, borderRadius: 'wsControl', fontFamily: 'wsUi', fontSize: '17px', fontWeight: 'black', cursor: 'pointer' }), wordsNotReady);
const cancel = css({ bg: 'ws.surfaceSoft', color: 'ws.text', '--veil': 'token(colors.ws.action)' });
const confirm = css({ bg: 'ws.action', color: 'ws.onAction' });

const page = () => document.getElementById('main-content');

/** Asks before leaving a game; the server deletes one that its last player leaves. */
export function LeaveSheet({ open, alone, opener, onClose, onConfirm }: {
  readonly open: boolean;
  readonly opener: RefObject<HTMLElement | null>;
  readonly alone: boolean;
  readonly onClose: () => void;
  readonly onConfirm: () => Promise<void>;
}) {
  const [pending, setPending] = useState(false);
  const left = useRef(false);
  const asking = useRef(open);
  // The button that opened the question goes with the row of the game.
  const after = useCallback(() => (!left.current && opener.current?.isConnected ? opener.current : page()), [opener]);
  useEffect(() => {
    // Escape can come before the sheet has taken the focus from the menu.
    if (asking.current && !open && document.activeElement === document.body) after()?.focus({ preventScroll: true });
    asking.current = open;
    if (open) left.current = false;
  }, [open, after]);
  const { show: showToast } = useToast();
  const leave = () => {
    if (pending) return;
    setPending(true);
    onConfirm()
      .then(() => { left.current = true; onClose(); }, () => showToast({ text: t(alone ? 'lobby.delete.error' : 'lobby.leave.error'), tone: 'error' }))
      .finally(() => setPending(false));
  };
  return (
    <Sheet
      open={open}
      onClose={() => { if (!pending) onClose(); }}
      finalFocusEl={after}
      role="alertdialog"
      title={t(alone ? 'lobby.leave.confirm.deleteTitle' : 'lobby.leave.confirm.leaveTitle')}
      description={t(alone ? 'lobby.leave.confirm.deleteBody' : 'lobby.leave.confirm.leaveBody')}
    >
      <div className={buttons}>
        <button type="button" className={cx(button, cancel, focusable, sinks)} onClick={() => { if (!pending) onClose(); }} aria-disabled={pending || undefined} aria-busy={pending || undefined}>{t('lobby.leave.confirm.cancel')}</button>
        <button type="button" className={cx(button, confirm, focusable, sinks)} onClick={leave} aria-disabled={pending || undefined} aria-busy={pending || undefined}>
          {pending ? t('lobby.leave.processing') : t(alone ? 'lobby.leave.confirm.delete' : 'lobby.leave.confirm.leave')}
        </button>
      </div>
    </Sheet>
  );
}
