import type { ReactNode } from 'react';
import { css, cx } from 'styled-system/css';
import { AssistCooldown, type AssistCooldownProps } from '@/ui/components/grid/AssistCooldown';
import { useLastCell } from '@/ui/components/grid/useLastCell';
import { useTouchPrimary } from '@/ui/components/keyboard';
import { InfoPopover } from '@/ui/components/primitives/InfoPopover';
import { focusable } from '@/ui/home/homeStyles';

const slot = css({ display: 'flex', alignItems: 'center', gap: '10px', minWidth: 0, '@media (min-width: 1024px) and (pointer: fine)': { flexDirection: 'column', alignItems: 'stretch' } });
const pill = css({ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '7px', minHeight: '44px', padding: '0 18px 0 14px', border: 0, borderRadius: '22px', fontFamily: 'wsUi', fontSize: '15px', fontWeight: 'black', '@media (min-width: 1024px) and (pointer: fine)': { minHeight: '48px', borderRadius: '16px', fontSize: '16px' } });
const ready = css({ cursor: 'pointer', bg: 'ws.surface', color: 'ws.text', '@media (min-width: 1024px) and (pointer: fine)': { bg: 'ws.check', color: 'ws.onCheck' }, '&[aria-disabled=true]': { opacity: 0.55, cursor: 'not-allowed' } });
const waiting = css({ bg: 'ws.surface', color: 'ws.text', '@media (min-width: 1024px) and (pointer: fine)': { bg: 'ws.surfaceSoft' } });

export interface AssistButtonProps {
  readonly icon: ReactNode;
  readonly label: string;
  readonly ariaLabel?: string;
  /** What it does, or why it cannot be used. */
  readonly info: string;
  readonly disabled: boolean;
  /** Nothing to press until the wait is over: the time left takes the button's place. */
  readonly cooling: boolean;
  readonly cooldown: AssistCooldownProps;
  readonly onActivate: () => void;
}

/** The one piece of help a grid offers. */
export function AssistButton({ icon, label, ariaLabel, info, disabled, cooling, cooldown, onActivate }: AssistButtonProps) {
  const lastCell = useLastCell();
  const touch = useTouchPrimary();
  // The button may give way to the wait: the cursor goes back to the grid rather than nowhere.
  const activate = () => {
    if (!touch) lastCell()?.focus();
    onActivate();
  };
  return (
    <div className={slot} data-tour="assist">
      {cooling ? null : (
        <InfoPopover info={info} onActivate={activate} disabled={disabled}>
          <button type="button" className={cx(pill, ready, focusable)} aria-label={ariaLabel} onMouseDown={(e) => e.preventDefault()}>{icon}{label}</button>
        </InfoPopover>
      )}
      <span className={cooling ? cx(pill, waiting) : undefined}><AssistCooldown {...cooldown} /></span>
    </div>
  );
}
