import type { Player, SessionId } from '@/domain/game';
import { t } from '@/ui/i18n';

/** Tells a guest who they wait for. */
export function hostStarts(players: ReadonlyArray<Player>, ownerSessionId: SessionId, inRace: boolean): string {
  const host = players.find((p) => p.sessionId === ownerSessionId);
  if (!host) return t(inRace ? 'v2.multiplayer.salon.someHostStartsRace' : 'v2.multiplayer.salon.someHostStarts');
  return t(inRace ? 'v2.multiplayer.salon.hostStartsRace' : 'v2.multiplayer.salon.hostStarts', { name: host.pseudonym });
}
