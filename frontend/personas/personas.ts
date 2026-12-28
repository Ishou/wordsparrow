import type { components as Game } from '../src/infrastructure/api/game/types';
import type { components as Grid } from '../src/infrastructure/api/grid/types';

export type Lobby = Game['schemas']['LobbySummary'];
export type CustomGrid = Grid['schemas']['CustomPuzzleSummary'];

/** A player of `docs/design/personas.md`, as the site would know them. */
export interface Persona {
  readonly access: 'guest' | 'account' | 'subscriber';
  readonly pseudonym?: string;
  /** Share solved of each daily grid, in percent, from yesterday backwards; days left out were never opened. */
  readonly past: ReadonlyArray<number>;
  readonly games?: ReadonlyArray<Lobby>;
  readonly custom?: ReadonlyArray<CustomGrid>;
  /** They arrive through a friend's link to a game, not through the home page. */
  readonly invited?: boolean;
}

const DAY = 86_400_000;
const ago = (days: number) => new Date(Date.now() - days * DAY).toISOString();
const uuid = (kind: number, n: number) => `0190e3a4-7a2c-7c9e-8f1${kind}-${String(n).padStart(12, '0')}`;

function game(n: number, friends: ReadonlyArray<string>, solvedCells: number, days: number, own: Partial<Lobby> = {}): Lobby {
  const players = ['Mésange', ...friends].map((pseudonym, i) => ({ pseudonym, self: i === 0 }));
  return {
    id: uuid(1, n), code: 'A2B3C4', state: 'IN_PROGRESS', gridConfig: { width: 11, height: 11 }, playerCount: players.length, connectedCount: 0,
    lastActivityAt: ago(days), progress: { solvedCells, totalCells: 100 }, ownerless: false, owned: false, players, ...own,
  };
}

const repeat = (pattern: ReadonlyArray<number>, days: number) => Array.from({ length: days }, (_, i) => pattern[i % pattern.length]);

export const PERSONAS = {
  visitor: { access: 'guest', past: [] },
  'invited-friend': { access: 'guest', past: [], invited: true },
  beginner: { access: 'account', pseudonym: 'Mésange', past: [100, 0, 100, 40] },
  'regular-guest': { access: 'guest', past: repeat([100, 100, 100, 0, 100, 60, 100], 45) },
  'regular-free': { access: 'account', pseudonym: 'Mésange', past: repeat([100, 60, 100, 100, 0, 100, 100, 100, 0, 30], 45), games: [game(1, ['Léa', 'Tom'], 71, 1), game(2, ['Léa'], 18, 6, { owned: true })] },
  subscriber: {
    access: 'subscriber', pseudonym: 'Mésange', past: repeat([60, 0, 100, 0, 100, 100, 0, 100, 100, 40], 60),
    games: [game(1, ['Léa', 'Tom'], 71, 1), game(2, ['Léa'], 18, 6, { owned: true }), game(3, ['Ana'], 44, 7), game(4, ['Tom', 'Ana', 'Noé'], 9, 8, { ownerless: true }), game(5, ['Léa', 'Tom', 'Ana', 'Noé', 'Zoé', 'Max'], 63, 10), game(6, ['Tom'], 100, 2, { state: 'COMPLETED' })],
    custom: [{ id: uuid(2, 1), width: 11, height: 11, confirmWords: true, totalLetterCells: 80, createdAt: ago(0) }],
  },
  returning: { access: 'subscriber', pseudonym: 'Mésange', past: [...repeat([0], 21), ...repeat([100, 100, 30, 100], 30)] },
} satisfies Record<string, Persona>;
