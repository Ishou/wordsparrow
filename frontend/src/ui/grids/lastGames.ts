import type { LobbyClient, LobbySummary } from '@/application/game';
import type { LobbyId } from '@/domain/game';

export interface GamesAnswer {
  readonly player: string;
  readonly list: ReadonlyArray<LobbySummary>;
  readonly failed?: boolean;
}

// Survives unmounts, so that coming back to the home shows the games at once; kept with the player they belong to.
const answers = new WeakMap<LobbyClient, GamesAnswer>();

export const lastGames = (client: LobbyClient): GamesAnswer | undefined => answers.get(client);

export function keepGames(client: LobbyClient, answer: GamesAnswer): void {
  answers.set(client, answer);
}

const timeOf = ({ lastActivityAt }: Pick<LobbySummary, 'lastActivityAt'>): number => Date.parse(lastActivityAt) || 0;

/** When a game counts as last played among the others: `played` makes it the last one, whatever this device's clock says. */
export function playedAt(list: ReadonlyArray<Pick<LobbySummary, 'id' | 'lastActivityAt'>>, id: LobbyId, startedAt: string, played: boolean): string {
  const before = list.find((game) => game.id === id);
  const at = played || !before ? Math.max(Date.now(), Math.max(0, ...list.map(timeOf)) + 1) : Math.max(timeOf(before), timeOf({ lastActivityAt: startedAt }));
  return new Date(at).toISOString();
}

/** Brings one game up to date in the list the home will draw, before the server is asked again. A game without its code yet keeps the one known here, and is new to the list only with it: its line shares a link. */
export function keepGame(client: LobbyClient, player: string, game: Omit<LobbySummary, 'lastActivityAt' | 'code'> & { readonly code?: string | null }, startedAt: string, played: boolean): void {
  const answer = answers.get(client);
  if (answer?.player !== player) return;
  const before = answer.list.find(({ id }) => id === game.id);
  const code = game.code ?? before?.code;
  if (code == null) return;
  const next: LobbySummary = { ...(before?.title !== undefined && { title: before.title }), ...game, code, lastActivityAt: playedAt(answer.list, game.id, startedAt, played) };
  answers.set(client, { player, list: [next, ...answer.list.filter(({ id }) => id !== game.id)] });
}

/** A game left for good is no longer in the list. */
export function dropGame(client: LobbyClient, id: LobbyId): void {
  const answer = answers.get(client);
  if (answer) answers.set(client, { ...answer, list: answer.list.filter((game) => game.id !== id) });
}
