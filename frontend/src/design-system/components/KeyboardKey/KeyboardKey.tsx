import { useRef, type KeyboardEvent, type MouseEvent, type PointerEvent, type ReactNode } from 'react';
import { Check, Backspace } from '@phosphor-icons/react';
import { css, cx } from 'styled-system/css';
import { touchRoom } from '../../touchRoom';

const base = css({
  display: 'inline-flex',
  alignItems: 'center',
  justifyContent: 'center',
  minWidth: '2.1em',
  height: 'var(--key, 44px)',
  padding: 0,
  _strongContrast: { border: '2px solid token(colors.ws.controlLine)' },
  borderRadius: 'wsKey',
  fontFamily: 'wsDisplay',
  fontWeight: 'medium',
  fontSize: 'var(--key-letter, 20px)',
  cursor: 'pointer',
  '--lip': '2px',
  // Pressed, it goes down into its own shadow.
  boxShadow: 'inset calc(var(--paper-side) * 1px) 1px 0 token(colors.ws.sheetEdge), calc(var(--paper-side) * var(--lip)) calc(1.5 * var(--lip)) 0 token(colors.ws.cellShade)',
  // Down at once, up with the finger; the letter does not wait for either.
  transition: 'transform token(durations.geste) token(easings.arrive)',
  _active: { transform: 'translateY(2px)', '--lip': '0px', transition: 'none', _motionReduce: { transform: 'none' } },
  _focusVisible: { outline: '3px solid var(--focus-here, token(colors.ws.focus))', outlineOffset: '2px' },
});

const byType = {
  letter: css({ bg: 'ws.surface', color: 'ws.text', _active: { bg: 'ws.actionSoft' } }),
  confirm: css({ bg: 'ws.sakuraDark', color: 'ws.onAction' }),
  backspace: css({ bg: 'ws.surface', color: 'ws.text', _active: { bg: 'ws.actionSoft' } }),
  icon: css({ bg: 'ws.surface', color: 'ws.text', _active: { bg: 'ws.actionSoft' } }),
} as const;

export type KeyboardKeyType = keyof typeof byType;

type LetterKeyProps = { readonly type: 'letter'; readonly label: string; readonly onPress?: () => void };
type GlyphKeyProps = { readonly type: 'confirm' | 'backspace'; readonly label?: string; readonly onPress?: () => void };
type IconKeyProps = { readonly type: 'icon'; readonly label: string; readonly icon: ReactNode; readonly onPress?: () => void };
export type KeyboardKeyProps = LetterKeyProps | GlyphKeyProps | IconKeyProps;

// Icon keys carry an accessible name since their glyph is decorative.
const ARIA: Record<KeyboardKeyType, string | undefined> = {
  letter: undefined,
  icon: undefined,
  confirm: 'Valider',
  backspace: 'Effacer',
};

// On a key while it answers a screen reader: the grid leaves the focus there (useGridNavigation).
const PRESSED_BY_EAR = 'data-pressed-by-ear';
// The click of a finger or a mouse comes this soon after it is lifted.
const CLICK_AFTER_MS = 1000;

export function KeyboardKey(props: KeyboardKeyProps) {
  const { type, label, onPress } = props;
  const lastPointer = useRef(-Infinity);
  // Fire on primary-button pointerdown + preventDefault so the focused grid cell never blurs (cursor stays put).
  const handlePointerDown = (e: PointerEvent<HTMLButtonElement>) => {
    if (e.button !== 0) return;
    e.preventDefault();
    lastPointer.current = e.timeStamp;
    onPress?.();
  };
  // A hold may last: its click is counted from the release.
  const handlePointerUp = (e: PointerEvent<HTMLButtonElement>) => {
    lastPointer.current = e.timeStamp;
  };
  // A screen reader presses with a click alone.
  const handleClick = (e: MouseEvent<HTMLButtonElement>) => {
    const ofPointer = e.timeStamp - lastPointer.current < CLICK_AFTER_MS;
    lastPointer.current = -Infinity;
    if (ofPointer) return;
    const key = e.currentTarget;
    key.toggleAttribute(PRESSED_BY_EAR, true);
    onPress?.();
    key.removeAttribute(PRESSED_BY_EAR);
  };
  // Enter/Space activation for keyboard users (pointerdown won't fire for them).
  const handleKeyDown = (e: KeyboardEvent<HTMLButtonElement>) => {
    if (e.key !== 'Enter' && e.key !== ' ') return;
    e.preventDefault();
    onPress?.();
  };
  const handleContextMenu = (e: MouseEvent) => e.preventDefault();
  return (
    <button
      type="button"
      data-key={type}
      aria-label={ARIA[type] ?? label}
      className={cx(touchRoom, base, byType[type])}
      onPointerDown={handlePointerDown}
      onPointerUp={handlePointerUp}
      onClick={handleClick}
      onKeyDown={handleKeyDown}
      onContextMenu={handleContextMenu}
    >
      {type === 'letter' ? <span>{label}</span> : null}
      {props.type === 'icon' ? props.icon : null}
      {type === 'confirm' ? <Check aria-hidden="true" weight="bold" /> : null}
      {type === 'backspace' ? <Backspace aria-hidden="true" weight="bold" /> : null}
    </button>
  );
}
