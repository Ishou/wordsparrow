import type { ReactNode } from 'react';
import { Check } from '@phosphor-icons/react';
import { css, cx } from 'styled-system/css';
import { focusRing } from '@/ui/home/homeStyles';

export const tiles = css({ display: 'grid', gridTemplateColumns: 'repeat(3, minmax(0, 1fr))', gap: '10px' });
// A drawing to choose gets a ring, not a veil: the veil would sit unseen behind it.
const tile = css({
  position: 'relative', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'flex-end', gap: '10px', width: '100%', minHeight: '104px', padding: '12px 4px', border: '3px solid transparent', borderRadius: '18px', bg: 'ws.jade', color: 'ws.text', fontFamily: 'wsUi', fontSize: '15.5px', fontWeight: 'black', lineHeight: '20px', cursor: 'pointer',
  transition: 'box-shadow 140ms ease-out',
  '@media (hover: hover) and (pointer: fine)': { '&:hover:not(:disabled)': { boxShadow: '0 0 0 2.5px color-mix(in srgb, token(colors.ws.action) 45%, transparent)' } },
  _motionReduce: { transition: 'none' },
});
const chosen = css({ borderColor: 'ws.action', bg: 'ws.sakuraBlush' });
const drawing = css({ display: 'flex', flex: 1, alignItems: 'center' });
const tick = css({ position: 'absolute', top: '-9px', right: '-9px', display: 'flex', alignItems: 'center', justifyContent: 'center', width: '24px', height: '24px', borderRadius: '50%', border: '2px solid token(colors.ws.surface)', bg: 'ws.action', color: 'ws.onAction' });

/** A choice understood by its drawing first, by its words second. */
export function ChoiceTile({ on, onChoose, label, children }: {
  readonly on: boolean;
  readonly onChoose: () => void;
  readonly label: ReactNode;
  readonly children: ReactNode;
}) {
  return (
    <button type="button" className={cx(tile, on && chosen, focusRing)} aria-pressed={on} onClick={onChoose}>
      <span className={drawing} aria-hidden="true">{children}</span>
      {label}
      {on ? <span className={tick}><Check size={13} weight="bold" aria-hidden="true" /></span> : null}
    </button>
  );
}
