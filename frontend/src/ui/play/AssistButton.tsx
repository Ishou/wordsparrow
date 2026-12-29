import { useEffect, useRef, type ReactNode } from 'react';
import { Lightbulb } from '@phosphor-icons/react';
import { css, cx } from 'styled-system/css';
import { AssistCooldown, type AssistCooldownProps } from '@/ui/components/grid/AssistCooldown';
import { useLastCell } from '@/ui/components/grid/useLastCell';
import { useTouchPrimary } from '@/ui/components/keyboard';
import { play } from '@/ui/lib/motion';
import { useIsDesktop } from '@/ui/lib/useIsDesktop';
import { InfoPopover } from '@/ui/components/primitives/InfoPopover';
import { focusable } from '@/ui/home/homeStyles';
import { RestTip } from './RestTip';

const slot = css({ display: 'flex', flex: 'none', '@media (min-width: 1024px) and (pointer: fine)': { flexDirection: 'column', alignItems: 'stretch' } });
const pill = css({ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '6px', minHeight: '44px', padding: '0 15px 0 12px', border: 0, borderRadius: '22px', fontFamily: 'wsUi', fontSize: '15px', fontWeight: 'black', '@media (max-width: 359px)': { padding: '0 11px' }, '@media (min-width: 1024px) and (pointer: fine)': { gap: '7px', minHeight: '48px', padding: '0 18px 0 14px', borderRadius: '16px', fontSize: '16px' } });
// As quiet as the round buttons beside it: pressed by mistake, it is gone for half an hour.
const glass = css({ bg: 'color-mix(in srgb, token(colors.ws.surface) 72%, transparent)', color: 'ws.text', _dark: { bg: 'color-mix(in srgb, token(colors.ws.text) 18%, transparent)' } });
const solid = css({ bg: 'ws.check', color: 'ws.onCheck' });
const ready = css({ cursor: 'pointer', '&[aria-disabled=true]': { opacity: 0.55, cursor: 'not-allowed' } });
const resting = css({ bg: 'ws.surfaceSoft', color: 'ws.text' });
const waits = css({ position: 'relative' });
// On the corner, where it takes nothing from the title beside it.
const badge = css({ position: 'absolute', top: '-3px', right: '-3px', display: 'grid', placeItems: 'center', width: '20px', height: '20px', borderRadius: '50%', bg: 'ws.check', color: 'ws.onCheck' });
const iconBox = css({ display: 'flex', '@media (max-width: 359px)': { display: 'none' } });
const unseen = css({ srOnly: true });

export interface AssistButtonProps {
  readonly icon: ReactNode;
  readonly label: string;
  readonly ariaLabel?: string;
  /** What it does, or why it cannot be used. */
  readonly info: string;
  readonly disabled: boolean;
  /** Disabled only until the server has answered. */
  readonly busy?: boolean;
  /** Nothing to check until the wait is over: the time left takes the button's place, and leads to a tip. */
  readonly cooling: boolean;
  readonly cooldown: AssistCooldownProps;
  readonly onActivate: () => void;
  /** Asks a guest to sign in, in place of `onActivate`. */
  readonly onSignIn?: () => void;
}

/** The one piece of help a grid offers. */
export function AssistButton({ icon, label, ariaLabel, info, disabled, busy, cooling, cooldown, onActivate, onSignIn }: AssistButtonProps) {
  const lastCell = useLastCell();
  const touch = useTouchPrimary();
  const isDesktop = useIsDesktop();
  const iconRef = useRef<HTMLSpanElement>(null);
  const wasCooling = useRef(cooling);
  useEffect(() => {
    if (wasCooling.current && !cooling) play(iconRef.current, 'back', [{ transform: 'scale(0.5)' }, { transform: 'none' }], { duration: 'eclosion' });
    wasCooling.current = cooling;
  }, [cooling]);
  // The button may give way to the wait: the cursor goes back to the grid rather than nowhere.
  const activate = () => {
    if (!touch) lastCell()?.focus();
    onActivate();
  };
  return (
    <div className={slot} data-tour="assist">
      {cooling ? null : (
        <InfoPopover info={info} onActivate={onSignIn ?? activate} disabled={disabled} busy={busy}>
          <button type="button" className={cx(pill, ready, isDesktop ? solid : glass, focusable)} aria-label={ariaLabel} aria-haspopup={onSignIn && 'dialog'} onMouseDown={(e) => e.preventDefault()}><span ref={iconRef} className={iconBox}>{icon}</span>{label}</button>
        </InfoPopover>
      )}
      {/* The header has no room for a wait beside a button that still answers. */}
      <span className={cooling ? cx(pill, waits, isDesktop ? resting : glass) : isDesktop ? undefined : unseen}>
        <AssistCooldown {...cooldown} />
        {cooling ? <><span className={badge} aria-hidden="true"><Lightbulb size={13} weight="fill" /></span><RestTip wait={cooldown.label} /></> : null}
      </span>
    </div>
  );
}
