import { useSyncExternalStore } from 'react';
import { Wind } from '@phosphor-icons/react';
import type { ReducedMotionStore } from '@/application/session/ReducedMotionStore';
import { t } from '@/ui/i18n';
import { deviceWantsLessMotion, watchDeviceMotion } from '@/ui/lib/motion';
import { SwitchRow } from './SwitchRow';

/** Less motion: the choice of the player, or already that of their device, which they cannot undo here. */
export function MotionRow({ store }: { readonly store: ReducedMotionStore }) {
  const byDevice = useSyncExternalStore(watchDeviceMotion, deviceWantsLessMotion, () => false);
  return <SwitchRow icon={Wind} tone="ciel" store={store} alwaysOn={byDevice} label={t('v2.reglages.motion.label')} sub={byDevice ? t('v2.reglages.motion.byDevice') : undefined} />;
}
