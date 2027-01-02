import { memo, useLayoutEffect, useRef, type KeyboardEvent, type MouseEvent, type ReactNode } from 'react';
import { Dialog } from '@ark-ui/react/dialog';
import { Portal } from '@ark-ui/react/portal';
import { css, cx } from 'styled-system/css';
import { pastWords } from './pageStyles';
import { useKeyboardRoom } from './useKeyboardRoom';
import { useSheetDrag } from './useSheetDrag';

const scrim = css({
  position: 'fixed', inset: 0, zIndex: 1000, bg: 'ws.scrim', opacity: 'var(--lit, 1)', transition: 'opacity {durations.passage} {easings.arrive}',
  animation: 'wsFade token(durations.passage) token(easings.arrive)',
  '&[data-state="closed"]': { transition: 'none', animation: 'wsFadeOut token(durations.passage) token(easings.part) forwards' },
});
const positioner = css({ position: 'fixed', inset: 0, bottom: 'var(--keyboard, 0px)', transition: 'bottom {durations.passage} {easings.arrive}', zIndex: 1001, display: 'flex', alignItems: 'flex-end', justifyContent: 'center', lg: { alignItems: 'center', padding: '24px' } });
const sheet = css({
  position: 'relative', display: 'flex', flexDirection: 'column', width: '100%', maxWidth: '520px', maxHeight: 'calc(100% - env(safe-area-inset-top))', borderRadius: 'token(radii.wsSheet) token(radii.wsSheet) 0 0', bg: 'ws.surface', color: 'ws.text', boxShadow: 'wsSheet', fontFamily: 'wsUi', outline: 'none',
  transform: 'translateY(var(--pull, 0px))', transition: 'transform {durations.passage} {easings.arrive}',
  animation: 'wsSheetUp token(durations.passage) token(easings.arrive)',
  '&[data-state="closed"]': { transition: 'none', animation: 'wsSheetDown token(durations.passage) token(easings.part) forwards' },
  // Keeps the page hidden under a sheet pulled upwards, or while the keyboard leaves.
  _after: { content: '""', position: 'absolute', top: '100%', insetInline: 0, height: 'calc(40px + var(--keyboard, 0px))', bg: 'inherit' },
  lg: {
    maxWidth: '440px', maxHeight: '100%', borderRadius: 'wsPanel', boxShadow: 'wsPanel', overflow: 'hidden', _after: { display: 'none' },
    animation: 'wsFade token(durations.passage) token(easings.arrive)',
    '&[data-state="closed"]': { animation: 'wsFadeOut token(durations.geste) token(easings.part) forwards' },
  },
});
// `none` keeps the browser from taking the gesture for a scroll.
const head = css({ flex: 'none', padding: '12px 22px 8px', touchAction: 'none', userSelect: 'none', cursor: 'grab', _active: { cursor: 'grabbing' }, lg: { padding: '26px 26px 8px', touchAction: 'auto', userSelect: 'auto', cursor: 'auto' } });
const grab = css({ display: 'block', width: '42px', height: '5px', margin: '0 auto 20px', borderRadius: '2px', bg: 'color-mix(in srgb, token(colors.ws.controlLine) 55%, token(colors.ws.surface))', lg: { display: 'none' } });
const heading = css({ margin: 0, fontFamily: 'wsDisplay', fontSize: '23px', fontWeight: 'semibold', lineHeight: '28px' });
const body = css({ flex: '0 1 auto', minHeight: 0, overflowY: 'auto', scrollPaddingBlock: '12px', overscrollBehavior: 'contain', padding: '0 22px calc(env(safe-area-inset-bottom) + 24px)', lg: { padding: '0 26px 26px' } });
const text = css({ margin: 0, fontSize: '16px', lineHeight: '24px' });
const content = css({ display: 'flex', flexDirection: 'column', gap: '12px', marginTop: '18px' });

const DOUBLE_TAP_MS = 400;

// Enter held on what opened the sheet repeats on the first button of the sheet.
const ignoreHeldEnter = (event: KeyboardEvent) => { if (event.repeat && event.key === 'Enter' && (event.target as Element).closest('a, button')) event.preventDefault(); };

export interface SheetProps {
  readonly open: boolean;
  readonly onClose: () => void;
  readonly title: string;
  readonly description?: ReactNode;
  readonly children: ReactNode;
  /** `alertdialog` for a question that must be answered before going on. */
  readonly role?: 'dialog' | 'alertdialog';
  /** Where the focus goes back to, when it is not the control that opened the sheet. */
  readonly finalFocusEl?: () => HTMLElement | null;
  /** Once it has left the screen: two open dialogs fight over the focus. */
  readonly onClosed?: () => void;
  /** It comes up where the finger is: the second tap of a double tap must neither choose nor close. */
  readonly underFinger?: boolean;
  readonly testId?: string;
  readonly backdropTestId?: string;
}

/** A question over the page: it comes from the bottom of a phone, and is a window in the middle of a computer. */
export function Sheet({ open, onClose, role = 'dialog', finalFocusEl, onClosed, underFinger = false, testId, backdropTestId, ...words }: SheetProps) {
  const drag = useSheetDrag(onClose);
  const openedAt = useRef(0);
  useLayoutEffect(() => { if (open) openedAt.current = performance.now(); }, [open]);
  const tooSoon = () => underFinger && performance.now() - openedAt.current < DOUBLE_TAP_MS;
  // A click from the keyboard counts zero presses.
  const ignoreSecondTap = (event: MouseEvent) => { if (event.detail > 0 && tooSoon()) { event.preventDefault(); event.stopPropagation(); } };
  // Left to itself, an `alertdialog` looks for a close button to focus: without one, the page behind stays active.
  const initialFocusEl = role === 'alertdialog' ? () => drag.sheet.current : undefined;
  return (
    <Dialog.Root open={open} role={role} initialFocusEl={initialFocusEl} finalFocusEl={finalFocusEl} onOpenChange={(d) => { if (!d.open) onClose(); }} onExitComplete={onClosed} onInteractOutside={(event) => { if (tooSoon()) event.preventDefault(); }} modal lazyMount unmountOnExit closeOnInteractOutside closeOnEscape preventScroll>
      <Portal>
        <Dialog.Backdrop ref={drag.scrim} className={scrim} data-testid={backdropTestId} />
        <Dialog.Positioner className={positioner}>
          <Dialog.Content ref={drag.sheet} className={sheet} data-testid={testId} onKeyDownCapture={ignoreHeldEnter} onClickCapture={ignoreSecondTap}>
            <Words open={open} head={drag.head} sheet={drag.sheet} {...words} />
          </Dialog.Content>
        </Dialog.Positioner>
      </Portal>
    </Dialog.Root>
  );
}

type WordsProps = Pick<SheetProps, 'open' | 'title' | 'description' | 'children'> & Pick<ReturnType<typeof useSheetDrag>, 'head' | 'sheet'>;

/** Keeps its last words while the sheet goes away: the screen behind has often forgotten them already. */
const Words = memo(function Words({ head: gesture, sheet: self, title, description, children }: WordsProps) {
  useKeyboardRoom(self);
  return (
    <>
      <div className={head} {...gesture}>
        <span aria-hidden="true" className={grab} />
        <Dialog.Title className={heading}>{title}</Dialog.Title>
      </div>
      <div className={body}>
        {description === undefined ? null : <Dialog.Description className={text}>{description}</Dialog.Description>}
        <div className={cx(content, pastWords)}>{children}</div>
      </div>
    </>
  );
}, (_, next) => !next.open);
