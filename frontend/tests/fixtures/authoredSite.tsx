import { render } from '@testing-library/react';
import { RouterProvider } from '@tanstack/react-router';
import { authoredMakings as makingsOf, AuthoredPuzzleError, type AuthoredPuzzleErrorKind, type AuthoredPuzzles } from '@/application';
import { NOOP_ANALYTICS } from '@/application/analytics';
import type { Puzzle } from '@/domain';
import { localStorageAuthored } from '@/infrastructure/session/localStorageAuthored';
import { AuthProvider } from '@/ui/components/auth';
import { ToastProvider } from '@/ui/components/primitives';
import { createAppRouter } from '@/ui/router';
import type { AppRouterContext } from '@/ui/routes/__root';
import { createInMemorySoloEntriesStore } from './inMemorySoloEntriesStore';

export const entries = [{ word: 'Ré', clue: 'Une note' }];
/** One word of two letters. */
export const puzzle: Puzzle = {
  id: 'mine', title: 't', language: 'fr', width: 3, height: 1, hintsAllowed: 0, hintsRemaining: 0, authored: { authorName: 'Camille' },
  cells: [
    { kind: 'definition', position: { row: 0, col: 0 }, clues: [{ text: 'Une note', arrow: 'right' }] },
    { kind: 'letter', position: { row: 0, col: 1 }, entry: '' },
    { kind: 'letter', position: { row: 0, col: 2 }, entry: '' },
  ],
};
export const summary = { id: 'mine', width: 3, height: 1, entries, createdAt: '2026-12-01T10:00:00Z' };
export const refuse = (kind: AuthoredPuzzleErrorKind) => () => Promise.reject(new AuthoredPuzzleError(kind, 'x'));
export const PLAYER = { userId: 'player-1', displayName: 'Camille', capabilities: [] };

/** The whole site at one address, for a player who made that grid. */
export async function open(path: string, api: Partial<AuthoredPuzzles> = {}, whoami: () => Promise<unknown> = async () => PLAYER, lastName: string | null = null, analytics = NOOP_ANALYTICS) {
  const authoredPuzzles = { open: async () => puzzle, list: async () => [summary], latest: async () => [summary], remove: async () => {}, ...api };
  const authoredMakings = makingsOf({ puzzles: authoredPuzzles as AuthoredPuzzles, drafts: localStorageAuthored, analytics: NOOP_ANALYTICS });
  const context = { authoredPuzzles, authoredDrafts: localStorageAuthored, authoredMakings, analytics, soloEntriesStore: createInMemorySoloEntriesStore() } as unknown as AppRouterContext;
  window.history.replaceState({}, '', path);
  const router = createAppRouter({ context });
  render(<AuthProvider authClient={{ whoami } as never} getPseudonym={() => 'Lapin 1'} signInMemory={{ load: () => lastName, remember: () => {} } as never}><ToastProvider><RouterProvider router={router} /></ToastProvider></AuthProvider>);
  return router;
}
