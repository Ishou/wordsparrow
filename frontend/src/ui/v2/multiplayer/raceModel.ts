import type { PlayerId, RaceStanding } from '@/domain/game';
import { t } from '@/ui/i18n';

export interface Racer extends RaceStanding {
  readonly me: boolean;
  /** Two players with the same share share a place, until they finish; who gave up has none. */
  readonly place: number | null;
  /** Gone, or without connection, before the end. */
  readonly offline: boolean;
}

/** The racers in the order of their seats, so that nobody moves when a place changes. */
export function racersOf(standings: readonly RaceStanding[], me: PlayerId): Racer[] {
  const placed = standings.filter((s) => !s.gaveUp);
  const isAhead = (other: RaceStanding, than: RaceStanding) => other.rank !== null || other.percent > than.percent;
  return [...standings]
    .sort((a, b) => a.seat - b.seat)
    .map((s) => ({ ...s, me: s.playerId === me, place: s.gaveUp ? null : s.rank ?? 1 + placed.filter((other) => isAhead(other, s)).length, offline: s.rank === null && !s.playing && !s.gaveUp }));
}

export const nameOf = (racer: Racer): string => (racer.me ? t('v2.multiplayer.salon.you') : racer.pseudonym);

export const racerInWords = (racer: Racer): string =>
  racer.place === null ? t('v2.multiplayer.race.standingGaveUp', { name: nameOf(racer) }) : t(racer.offline ? 'v2.multiplayer.race.standingOffline' : 'v2.multiplayer.race.standing', { name: nameOf(racer), place: racer.place, percent: racer.percent });
