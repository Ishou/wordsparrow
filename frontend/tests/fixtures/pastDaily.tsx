import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { createMemoryHistory, createRootRoute, createRouter, RouterProvider, type AnyRouter } from '@tanstack/react-router';
import { expect, vi, type Mock } from 'vitest';
import type { GridSolution, PuzzleRepository, PuzzleSolver } from '@/application';
import type { SoloEntriesStore } from '@/application/solo/SoloEntriesStore';
import type { Puzzle } from '@/domain';
import { AnnouncerProvider } from '@/ui/components/a11y/Announcer';
import { AuthProvider } from '@/ui/components/auth';
import { PlayScreen, type PlayScreenProps } from '@/ui/play/PlayScreen';
import { createInMemorySoloEntriesStore } from './inMemorySoloEntriesStore';

export const puzzle: Puzzle = {
  id: 'grid-1', title: 't', language: 'fr', width: 4, height: 1, hintsAllowed: 0, hintsRemaining: 0,
  cells: [
    { kind: 'definition', position: { row: 0, col: 0 }, clues: [{ text: 'Précieux', arrow: 'right' }] },
    ...[1, 2, 3].map((col) => ({ kind: 'letter' as const, position: { row: 0, col }, entry: '' as const })),
  ],
};
export const solution: GridSolution = { puzzleId: 'grid-1', cells: [...'ORS'].map((letter, i) => ({ row: 0, column: i + 1, letter })) };
export const PAST = '2026-05-04';

export interface PastDaily {
  readonly container: HTMLElement;
  readonly router: AnyRouter;
  readonly unmount: () => void;
  readonly store: SoloEntriesStore;
  readonly save: Mock;
  readonly lock: Mock;
  readonly fetchSolution: Mock;
  readonly trackEvent: Mock;
  readonly validate: Mock;
}

// The player wrote O, right, then X, wrong, and left the last cell empty.
export async function openPast({ player = null, whoami = async () => player, lastName, answer = async () => solution, store = createInMemorySoloEntriesStore(), ...props }: Partial<PlayScreenProps> & { readonly player?: object | null; readonly whoami?: () => Promise<object | null>; readonly lastName?: string; readonly answer?: () => Promise<GridSolution | null>; readonly store?: SoloEntriesStore } = {}): Promise<PastDaily> {
  store.save('grid-1', 0, 1, 'O');
  store.save('grid-1', 0, 2, 'X');
  const save = vi.spyOn(store, 'save');
  const lock = vi.spyOn(store, 'lockCell');
  const fetchSolution = vi.fn(answer);
  const trackEvent = vi.fn();
  const validate = vi.fn(async () => ({ solved: true }));
  const rootRoute = createRootRoute({
    component: () => (
      <AuthProvider authClient={{ whoami } as never} signInMemory={{ load: () => lastName, remember: () => {} }} getPseudonym={() => 'Lapin 1'}>
        <AnnouncerProvider><main>
          <PlayScreen
            puzzle={puzzle}
            date={PAST}
            puzzleRepository={{ listDailySummaries: async () => ({ items: [], hasMore: false }) } as unknown as PuzzleRepository}
            puzzleSolver={{ validate } as unknown as PuzzleSolver}
            soloEntriesStore={store}
            dailySolutions={{ fetchSolution }}
            analytics={{ trackEvent }}
            {...props}
          />
        </main></AnnouncerProvider>
      </AuthProvider>
    ),
  });
  const router = createRouter({ routeTree: rootRoute, history: createMemoryHistory() });
  const view = render(<RouterProvider router={router} />);
  await screen.findByRole('textbox', { name: 'Ligne 1, colonne 2' });
  return { container: view.container, router, unmount: view.unmount, store, save, lock, fetchSolution, trackEvent, validate };
}

export const press = (name: string | RegExp, within_: ReturnType<typeof within> | typeof screen = screen) => fireEvent.click(within_.getByRole('button', { name }));
export const sheet = (name = 'Que veux-tu révéler ?') => screen.findByRole('dialog', { name });
export const letters = () => screen.getAllByRole<HTMLInputElement>('textbox', { hidden: screen.queryByRole('dialog') !== null }).map((cell) => [cell.getAttribute('aria-label'), cell.value]);
export async function choose(part: string) {
  fireEvent.click(await screen.findByRole('button', { name: 'Révéler' }));
  press(part, within(await sheet()));
}
export async function show() {
  await choose('Toute la grille');
  press('Voir la solution', within(await sheet('Voir la solution ?')));
  await screen.findByRole('button', { name: 'Revenir à ma grille' });
  await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
}

// Two words of four and three letters: half of the grid is four letters.
const WORDS = ['OURS', 'BLE'];
export const larger: Puzzle = {
  ...puzzle, id: 'grid-3', width: 5, height: 2,
  cells: WORDS.flatMap((word, row) => [
    { kind: 'definition' as const, position: { row, col: 0 }, clues: [{ text: `Mot ${row + 1}`, arrow: 'right' as const }] },
    ...[...word].map((_, i) => ({ kind: 'letter' as const, position: { row, col: i + 1 }, entry: '' as const })),
  ]),
};
export const largerSolution: GridSolution = { puzzleId: 'grid-3', cells: WORDS.flatMap((word, row) => [...word].map((letter, i) => ({ row, column: i + 1, letter }))) };
export const openLarger = (props = {}): Promise<PastDaily> => openPast({ puzzle: larger, answer: async () => largerSolution, ...props });
export const values = () => letters().map(([, value]) => value).join('');
export const focusCell = (at: number) => act(() => screen.getAllByRole('textbox')[at]!.focus());
