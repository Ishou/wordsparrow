import { useState } from 'react';
import { Switch } from '@ark-ui/react/switch';
import { Check } from '@phosphor-icons/react';
import { css, cx } from 'styled-system/css';
import { lineVeil, veil } from '@/ui/home/homeStyles';
import { RowFace, type RowFaceProps } from './SettingsRow';

const row = css({ display: 'flex', alignItems: 'center', gap: '14px', minHeight: '64px', padding: '8px 0', cursor: 'pointer' });
const track = css({
  display: 'flex', alignItems: 'center', flex: 'none', marginRight: '-3px', width: '56px', height: '32px', padding: '3px', borderRadius: '16px', bg: 'ws.surfaceSoft', boxShadow: 'inset 0 0 0 2px token(colors.ws.textMuted)', transition: 'background-color {durations.geste} {easings.arrive}, box-shadow {durations.geste} {easings.arrive}',
  '&[data-state=checked]': { bg: 'ws.check', boxShadow: 'none' }, _focusVisible: { outline: '3px solid token(colors.ws.focus)', outlineOffset: '2px' },
});
const thumb = css({
  display: 'flex', alignItems: 'center', justifyContent: 'center', width: '26px', height: '26px', borderRadius: '50%', bg: 'ws.textMuted', color: 'ws.check', transform: 'scale(0.75)', transition: 'transform {durations.geste} {easings.arrive}, background-color {durations.geste} {easings.arrive}',
  '& > svg': { opacity: 0, transition: 'opacity {durations.geste} {easings.arrive}' }, '&[data-state=checked]': { bg: 'ws.onCheck', transform: 'translateX(24px)', '& > svg': { opacity: 1 } },
});

interface ToggleProps extends RowFaceProps {
  readonly on: boolean;
  readonly onChange: (on: boolean) => void;
}

/** One on/off line of a settings card; the whole line can be pressed. */
export function Toggle({ on, onChange, label, ...face }: ToggleProps) {
  return (
    <Switch.Root checked={on} onCheckedChange={({ checked }) => onChange(checked)} className={cx(row, veil, lineVeil)}>
      <RowFace {...face} label={<Switch.Label>{label}</Switch.Label>} />
      <Switch.Control className={track}>
        <Switch.Thumb className={thumb}><Check size={14} weight="bold" aria-hidden="true" /></Switch.Thumb>
      </Switch.Control>
      {/* An on/off toggle, not Ark's default checkbox role. */}
      <Switch.HiddenInput role="switch" />
    </Switch.Root>
  );
}

export interface SwitchRowProps extends RowFaceProps {
  readonly store: { load(): boolean; set(on: boolean): void };
}

/** A setting that applies and is kept at once. */
export function SwitchRow({ store, ...face }: SwitchRowProps) {
  const [on, setOn] = useState(() => store.load());
  const change = (next: boolean) => {
    store.set(next);
    setOn(next);
  };
  return <Toggle {...face} on={on} onChange={change} />;
}
