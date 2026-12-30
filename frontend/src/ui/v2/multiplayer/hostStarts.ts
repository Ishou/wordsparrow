import type { Player } from '@/domain/game';
import { t } from '@/ui/i18n';

/** Tells a guest who they wait for. */
export function hostStarts(host: Player | undefined, inRace: boolean): string {
  if (!host) return t(inRace ? 'v2.multiplayer.salon.someHostStartsRace' : 'v2.multiplayer.salon.someHostStarts');
  return t(inRace ? 'v2.multiplayer.salon.hostStartsRace' : 'v2.multiplayer.salon.hostStarts', { name: host.pseudonym });
}
