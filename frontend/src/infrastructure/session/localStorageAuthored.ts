import type { AuthoredDrafts, Draft } from '@/application';
import type { AuthoredEntry } from '@/domain';
import { keepForPlayer } from './localStorageSession';

const DRAFT = 'wordsparrow.authored.draft';
const NOTHING: AuthoredEntry = { word: '', clue: '' };

const isEntry = (value: unknown): value is AuthoredEntry => typeof value === 'object' && value !== null && typeof (value as AuthoredEntry).word === 'string' && typeof (value as AuthoredEntry).clue === 'string';
const entriesOf = (value: unknown): AuthoredEntry[] => (Array.isArray(value) ? value.filter(isEntry) : []);

function read(key: string): unknown {
  try {
    return JSON.parse(globalThis.localStorage?.getItem(key) ?? 'null');
  } catch {
    return null;
  }
}
function write(key: string, value: unknown): void {
  try {
    keepForPlayer(key, JSON.stringify(value));
  } catch {
    // Without storage the draft lives as long as the page.
  }
}

export const localStorageAuthored: AuthoredDrafts = {
  load(player) {
    const kept = read(DRAFT) as (Partial<Draft> & { readonly player?: unknown }) | null;
    return kept?.player === player ? { entries: entriesOf(kept.entries), open: isEntry(kept.open) ? kept.open : NOTHING } : undefined;
  },
  save: (player, { entries, open }) => write(DRAFT, { player, entries, open }),
  clear(player) {
    if (player !== undefined && !localStorageAuthored.load(player)) return;
    try {
      globalThis.localStorage?.removeItem(DRAFT);
    } catch {
      // Nothing was kept.
    }
  },
  watch(changed) {
    const hear = ({ key }: StorageEvent) => { if (key === DRAFT || key === null) changed(read(DRAFT) === null); };
    globalThis.addEventListener?.('storage', hear);
    return () => globalThis.removeEventListener?.('storage', hear);
  },
};
