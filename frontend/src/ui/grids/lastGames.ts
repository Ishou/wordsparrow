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

/** Brings one game up to date in the list the home will draw, before the server is asked again; `played` makes it the last one, whatever this device's clock says. */
export function keepGame(client: LobbyClient, player: string, game: Omit<LobbySummary, 'lastActivityAt'>, startedAt: string, played: boolean): void {
  const answer = answers.get(client);
  if (answer?.player !== player) return;
  const before = answer.list.find(({ id }) => id === game.id);
  const latest = Math.max(0, ...answer.list.map(timeOf));
  const at = played || !before ? Math.max(Date.now(), latest + 1) : Math.max(timeOf(before), timeOf({ lastActivityAt: startedAt }));
  const next: LobbySummary = { ...(before?.title !== undefined && { title: before.title }), ...game, lastActivityAt: new Date(at).toISOString() };
  answers.set(client, { player, list: [next, ...answer.list.filter(({ id }) => id !== game.id)] });
}

/** A game left for good is no longer in the list. */
export function dropGame(client: LobbyClient, id: LobbyId): void {
  const answer = answers.get(client);
  if (answer) answers.set(client, { ...answer, list: answer.list.filter((game) => game.id !== id) });
}
