import { CircleHalf, TextAa, type Icon } from '@phosphor-icons/react';
import type { DisplaySetting, DisplayStore } from '@/application/session/DisplayStore';
import { t } from '@/ui/i18n';
import type { MessageKey } from '@/ui/i18n';
import { changeDisplay, useDisplay } from '@/ui/lib/display';
import { Toggle } from './SwitchRow';

type SwitchSetting = Exclude<DisplaySetting, 'thumbKeys'>;

const ROWS: Record<SwitchSetting, { readonly icon: Icon; readonly label: MessageKey; readonly sub?: MessageKey }> = {
  strongContrast: { icon: CircleHalf, label: 'v2.reglages.contrast.label' },
  largeText: { icon: TextAa, label: 'v2.reglages.largeText.label', sub: 'v2.reglages.largeText.sub' },
};

export const DISPLAY_SETTINGS = Object.keys(ROWS) as readonly SwitchSetting[];

/** How the site is drawn, the same line in the settings and in the menu of a grid. */
export function DisplayRow({ store, setting }: { readonly store: DisplayStore; readonly setting: SwitchSetting }) {
  const on = useDisplay(setting);
  const { icon, label, sub } = ROWS[setting];
  return <Toggle icon={icon} tone="sable" on={on} onChange={(next) => changeDisplay(store, setting, next)} label={t(label)} sub={sub && t(sub)} />;
}
