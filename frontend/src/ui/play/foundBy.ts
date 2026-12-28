import { seatOf, type Player, type PlayerId } from '@/domain/game';
import { t } from '@/ui/i18n';
import type { ClueCardProps } from './ClueCard';

/** Who found a finished word: everyone whose letters make it, since a crossing leaves its letter to whoever found it first. */
export function foundBy({ locked, seats }: Pick<ClueCardProps, 'locked' | 'seats'>, players: ReadonlyArray<Player>, currentPlayerId: PlayerId): ClueCardProps['foundBy'] {
  if (!locked.every(Boolean)) return undefined;
  const letters = new Map<number, number>();
  for (const seat of seats) {
    if (seat === undefined) return undefined;
    letters.set(seat, (letters.get(seat) ?? 0) + 1);
  }
  const finders = [...letters].sort((a, b) => b[1] - a[1]).map(([seat]) => players.find((p) => seatOf(players, p) === seat));
  if (!finders.every((p) => p !== undefined)) return undefined;
  const isMe = (p: Player) => p.playerId === currentPlayerId;
  const name = (p: Player) => (isMe(p) ? t('play.clue.me') : p.pseudonym);
  const [first, ...others] = finders;
  if (!first) return undefined;
  if (others.length === 0) return { text: t('play.clue.foundBy', { name: name(first) }), seat: seatOf(players, first) };
  if (others.length > 1) return { text: t('play.clue.foundByMore', { name: name(first), count: others.length }) };
  const [one, two] = isMe(first) ? [others[0], first] : [first, others[0]];
  return { text: t('play.clue.foundByTwo', { name: name(one), other: name(two) }) };
}
