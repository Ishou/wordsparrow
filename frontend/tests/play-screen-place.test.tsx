import { act, render, waitFor } from '@testing-library/react';
import { RouterProvider, createMemoryHistory, createRootRoute, createRoute, createRouter } from '@tanstack/react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { PuzzleRepository, PuzzleSolver } from '@/application';
import type { SoloEntriesStore } from '@/application/solo/SoloEntriesStore';
import type { GridPlace } from '@/application/session/GridPlaceStore';
import type { Puzzle } from '@/domain';
import { sessionStorageGridPlace as places } from '@/infrastructure/session/sessionStorageGridPlace';
import { PlayScreen } from '@/ui/play/PlayScreen';
import { AuthProvider } from '@/ui/components/auth';
import { fakeProgressSync } from './fixtures/fakeProgressSync';

const PUZZLE: Puzzle = {
  id: 'grid-1', title: 't', language: 'fr', width: 4, height: 2, hintsAllowed: 3, hintsRemaining: 3,
  cells: [0, 1].flatMap((row) => [
    { kind: 'definition' as const, position: { row, col: 0 }, clues: [{ text: `Mot ${row}`, arrow: 'right' as const }] as const },
    ...[1, 2, 3].map((col) => ({ kind: 'letter' as const, position: { row, col }, entry: '' })),
  ]),
};
const view = { scale: 1, x: 4, y: 6, whole: false, single: false, chosen: false, width: 390, height: 500, cell: 56, stride: 58, dpr: 1, pageTop: 0, pageHeight: 0 };
const PLACE: GridPlace = { position: { row: 1, col: 3 }, direction: 'across', view };

async function open(locked: ReadonlyArray<{ readonly row: number; readonly column: number }> = []) {
  const service = fakeProgressSync();
  const store = { load: () => [{ row: 0, column: 1, letter: 'A' }], loadLockedCells: () => locked, loadElapsed: () => 0, saveElapsed: () => {}, save: () => {}, lockCell: () => {} } as unknown as SoloEntriesStore;
  const root = createRootRoute();
  const route = createRoute({
    getParentRoute: () => root,
    path: '/',
    component: () => (
      <AuthProvider authClient={{ whoami: async () => null } as never} getPseudonym={() => 'Lapin 1'}>
        <PlayScreen puzzle={PUZZLE} puzzleRepository={{} as PuzzleRepository} puzzleSolver={{ validate: async () => ({ solved: false }) } as unknown as PuzzleSolver} soloEntriesStore={store} gridPlaces={places} progressSyncService={service} />
      </AuthProvider>
    ),
  });
  const { unmount } = render(<RouterProvider router={createRouter({ routeTree: root.addChildren([route]), history: createMemoryHistory() })} />);
  await waitFor(() => expect(document.querySelector('input[data-col="1"]')).not.toBeNull());
  return { service, unmount };
}
const inHand = () => (document.activeElement instanceof HTMLElement ? [document.activeElement.dataset.row, document.activeElement.dataset.col] : null);
const leave = () => window.dispatchEvent(new PageTransitionEvent('pagehide'));

beforeEach(() => {
  sessionStorage.clear();
  vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(390);
  vi.spyOn(HTMLElement.prototype, 'clientHeight', 'get').mockReturnValue(500);
});
afterEach(() => vi.restoreAllMocks());

describe('the place in a grid, when the page is loaded again', () => {
  it('is the cell that was in hand, and is kept again when the page goes away', async () => {
    places.keep(PUZZLE.id, PLACE);
    await open();
    expect(inHand()).toEqual(['1', '3']);
    leave();
    expect(places.read(PUZZLE.id)).toMatchObject({ position: { row: 1, col: 3 }, direction: 'across' });
  });

  it('stays on its cell even when that word was found on another device meanwhile', async () => {
    places.keep(PUZZLE.id, PLACE);
    await open([1, 2, 3].map((column) => ({ row: 1, column })));
    expect(inHand()).toEqual(['1', '3']);
  });

  it('is let go when the grid was finished on another device meanwhile', async () => {
    places.keep(PUZZLE.id, PLACE);
    await open([0, 1].flatMap((row) => [1, 2, 3].map((column) => ({ row, column }))));
    expect(document.querySelector('input:focus')).toBeNull();
  });

  it('is where the grid opens by itself when the cell is not in it, or when another grid was left', async () => {
    places.keep(PUZZLE.id, { ...PLACE, direction: 'down' });
    const { unmount } = await open();
    expect(inHand()).toEqual(['0', '2']);
    unmount();
    places.keep('grid-2', PLACE);
    await open();
    expect(inHand()).toEqual(['0', '2']);
  });

  it('is forgotten when the player goes to another screen, when the grid is finished or when it starts again', async () => {
    places.keep(PUZZLE.id, PLACE);
    const { unmount } = await open();
    unmount();
    expect(places.read(PUZZLE.id)).toBeNull();

    places.keep(PUZZLE.id, PLACE);
    const done = await open([0, 1].flatMap((row) => [1, 2, 3].map((column) => ({ row, column }))));
    leave();
    expect(places.read(PUZZLE.id)).toBeNull();
    done.unmount();

    const reload = vi.fn();
    vi.stubGlobal('location', { ...window.location, reload });
    const { service } = await open();
    act(() => service.announce([{ puzzleId: PUZZLE.id, restarted: true }]));
    expect(reload).toHaveBeenCalled();
    leave();
    expect(places.read(PUZZLE.id)).toBeNull();
    vi.unstubAllGlobals();
  });
});
