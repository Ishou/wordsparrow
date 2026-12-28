import type { ReactNode } from 'react';
import { Dialog } from '@ark-ui/react/dialog';
import { Portal } from '@ark-ui/react/portal';
import { css, cx } from 'styled-system/css';
import { pastWords } from './pageStyles';

const scrim = css({ position: 'fixed', inset: 0, zIndex: 1000, bg: 'ws.scrim', animation: 'wsFade 180ms ease-out', '&[data-state="closed"]': { animation: 'wsFadeOut 180ms ease-out forwards' } });
const positioner = css({ position: 'fixed', inset: 0, zIndex: 1001, display: 'flex', alignItems: 'flex-end', justifyContent: 'center', lg: { alignItems: 'center', padding: '24px' } });
const sheet = css({
  width: '100%', maxWidth: '520px', maxHeight: '100%', overflowY: 'auto', padding: '12px 22px calc(env(safe-area-inset-bottom) + 24px)', borderRadius: '28px 28px 0 0', bg: 'ws.surface', color: 'ws.text', fontFamily: 'wsUi', outline: 'none',
  animation: 'wsSheetUp 240ms cubic-bezier(0.32,0.72,0,1)', '&[data-state="closed"]': { animation: 'wsSheetDown 240ms cubic-bezier(0.32,0.72,0,1) forwards' },
  lg: { maxWidth: '440px', padding: '26px', borderRadius: '28px', animation: 'wsFade 150ms ease-out', '&[data-state="closed"]': { animation: 'wsFadeOut 150ms ease-out forwards' } },
});
const grab = css({ display: 'block', width: '42px', height: '5px', margin: '0 auto 20px', borderRadius: '999px', bg: 'ws.line', lg: { display: 'none' } });
const heading = css({ margin: '0 0 8px', fontFamily: 'wsDisplay', fontSize: '23px', fontWeight: 'semibold', lineHeight: '28px' });
const text = css({ margin: 0, fontSize: '16px', lineHeight: '24px' });
const content = css({ display: 'flex', flexDirection: 'column', gap: '12px', marginTop: '18px' });

export interface SheetProps {
  readonly open: boolean;
  readonly onClose: () => void;
  readonly title: string;
  readonly description: ReactNode;
  readonly children: ReactNode;
  readonly backdropTestId?: string;
}

/** A question over the page: it comes from the bottom of a phone, and is a window in the middle of a computer. */
export function Sheet({ open, onClose, title, description, children, backdropTestId }: SheetProps) {
  return (
    <Dialog.Root open={open} onOpenChange={(d) => { if (!d.open) onClose(); }} modal lazyMount unmountOnExit closeOnInteractOutside closeOnEscape preventScroll>
      <Portal>
        <Dialog.Backdrop className={scrim} data-testid={backdropTestId} />
        <Dialog.Positioner className={positioner}>
          <Dialog.Content className={sheet}>
            <span aria-hidden="true" className={grab} />
            <Dialog.Title className={heading}>{title}</Dialog.Title>
            <Dialog.Description className={text}>{description}</Dialog.Description>
            <div className={cx(content, pastWords)}>{children}</div>
          </Dialog.Content>
        </Dialog.Positioner>
      </Portal>
    </Dialog.Root>
  );
}
