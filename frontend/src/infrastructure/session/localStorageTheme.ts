// Ambience preference (ADR-0129). Storage failures degrade to the default, never throw.
import type { ThemePreference } from '@/application/session/ThemeStore';
import { bucketForHour, type DayBucket } from '@/domain/session/dayBucket';

export type { ThemePreference };

const KEY = 'wordsparrow.theme';
const FORMER_KEY = 'bliss.theme';

// Keeps the system bar in step with the top of the sky; index.html repeats this table and the hours for the first paint.
const THEME_COLOR: Readonly<Record<DayBucket, string>> = {
  matin: '#FBE3C4',
  apresMidi: '#8CC1E8',
  soir: '#E79C6E',
  nuit: '#1F3550',
};

export function loadThemePreference(): ThemePreference {
  try {
    const raw = globalThis.localStorage?.getItem(KEY) ?? globalThis.localStorage?.getItem(FORMER_KEY) ?? '';
    if (raw === 'sombre') return 'nuit';
    if (raw === 'clair') return 'apresMidi';
    return Object.hasOwn(THEME_COLOR, raw) ? (raw as DayBucket) : 'heure';
  } catch {
    return 'heure';
  }
}

export function saveThemePreference(pref: ThemePreference): void {
  try {
    globalThis.localStorage?.setItem(KEY, pref);
  } catch {
    // best-effort persistence
  }
}

export function applyThemePreference(pref: ThemePreference): void {
  const ambience = pref === 'heure' ? bucketForHour(new Date().getHours()) : pref;
  const { dataset } = document.documentElement;
  dataset.ambiance = ambience;
  dataset.theme = ambience === 'nuit' ? 'dark' : 'light';
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', THEME_COLOR[ambience]);
}

const GRID_SCREEN = /^\/(play|lobby)(\/|$)/;

// Coming back to the tab brings the ambience up to date, except over an open grid (ADR-0129 §4).
export function refreshThemeOnReturn(): void {
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState !== 'visible' || GRID_SCREEN.test(window.location.pathname)) return;
    applyThemePreference(loadThemePreference());
  });
}
