import { useReducer, useSyncExternalStore } from 'react';
import { Wind } from '@phosphor-icons/react';
import type { ReducedMotionStore } from '@/application/session/ReducedMotionStore';
import { t } from '@/ui/i18n';
import { reducedMotion, watchDeviceMotion } from '@/ui/lib/motion';
import { Toggle } from './SwitchRow';

/** Less motion: follows the device until the player touches it, then keeps their choice. */
export function MotionRow({ store }: { readonly store: ReducedMotionStore }) {
  const [, redraw] = useReducer((n: number) => n + 1, 0);
  const on = useSyncExternalStore(watchDeviceMotion, reducedMotion, () => false);
  const change = (next: boolean) => {
    store.set(next);
    redraw();
  };
  return <Toggle icon={Wind} tone="ciel" on={on} onChange={change} label={t('v2.reglages.motion.label')} />;
}
