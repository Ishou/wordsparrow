// How the player wants the site drawn; index.html reads it back before the first paint. Storage failures never throw.
import type { DisplaySetting, DisplayStore } from '@/application/session/DisplayStore';

const KEPT: Record<DisplaySetting, { readonly key: string; readonly attribute: string; readonly on: string; readonly off: string }> = {
  strongContrast: { key: 'wordsparrow.strongContrast', attribute: 'contrast', on: 'strong', off: 'normal' },
  largeText: { key: 'wordsparrow.largeText', attribute: 'text', on: 'large', off: 'normal' },
  thumbKeys: { key: 'wordsparrow.thumbKeys', attribute: 'keys', on: 'thumbs', off: 'bottom' },
};

export const localStorageDisplay: DisplayStore = {
  set: (setting, chosen) => {
    const { key, attribute, on, off } = KEPT[setting];
    document.documentElement.dataset[attribute] = chosen ? on : off;
    try {
      globalThis.localStorage?.setItem(key, chosen ? 'on' : 'off');
    } catch {
      // best-effort persistence
    }
  },
};
