import { useSyncExternalStore } from 'react';
import type { DisplaySetting, DisplayStore } from '@/application/session/DisplayStore';
import { useMedia } from './useIsDesktop';

const deviceContrast = () => window.matchMedia?.('(prefers-contrast: more)');
const listeners = new Set<() => void>();

/** What the player chose, otherwise what the device asks for; `_strongContrast` says the same in styles. */
const READ: Record<DisplaySetting, () => boolean> = {
  strongContrast: () => {
    const chosen = document.documentElement.dataset.contrast;
    return chosen ? chosen === 'strong' : (deviceContrast()?.matches ?? false);
  },
  largeText: () => document.documentElement.dataset.text === 'large',
};

function watch(onChange: () => void): () => void {
  const media = deviceContrast();
  media?.addEventListener('change', onChange);
  listeners.add(onChange);
  return () => {
    media?.removeEventListener('change', onChange);
    listeners.delete(onChange);
  };
}

export const useDisplay = (setting: DisplaySetting): boolean => useSyncExternalStore(watch, READ[setting], () => false);

/** Whether a grid is drawn with larger letters in this window; `_largeText` says the same in styles. */
export const useLargeText = (): boolean => {
  const chosen = useDisplay('largeText');
  return useMedia('(pointer: coarse), (min-height: 320px)') && chosen;
};

export function changeDisplay(store: DisplayStore, setting: DisplaySetting, on: boolean): void {
  store.set(setting, on);
  listeners.forEach((listener) => listener());
}
