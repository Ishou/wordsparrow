import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { RouterProvider, createMemoryHistory, createRootRoute, createRoute, createRouter } from '@tanstack/react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { PuzzleRepository, PuzzleSolver } from '@/application';
import { createSoloEntriesStore } from '@/application/solo/SoloEntriesStore';
import type { Puzzle } from '@/domain';
import {
  clearSoloEntriesForPuzzle,
  loadSoloElapsed,
  loadSoloEntries,
  loadSoloHintsUsed,
  loadSoloLockedCells,
  loadSoloPayload,
  recordSoloHintUsed,
  replaceSoloPayload,
  saveSoloElapsed,
  saveSoloLetter,
  saveSoloLockedCell,
} from '@/infrastructure/session/localStorageSolo';
import { GRID_NOT_SOLVED_MESSAGE } from '@/ui/components/grid/usePuzzleValidation';
import { PlayScreen } from '@/ui/play/PlayScreen';
import { AuthProvider } from '@/ui/components/auth';
import { fakeProgressSync } from './fixtures/fakeProgressSync';

const SESSION = 'session-1';
const PUZZLE: Puzzle = {
  id: 'grid-1', title: 't', language: 'fr', width: 4, height: 1, hintsAllowed: 3, hintsRemaining: 3,
  cells: [
    { kind: 'definition', position: { row: 0, col: 0 }, clues: [{ text: 'Début', arrow: 'right' }] },
    { kind: 'letter', position: { row: 0, col: 1 }, entry: '' },
    { kind: 'letter', position: { row: 0, col: 2 }, entry: '' },
    { kind: 'letter', position: { row: 0, col: 3 }, entry: '' },
  ],
};

const store = createSoloEntriesStore({
  getSessionId: () => SESSION,
  storage: {
    loadEntries: loadSoloEntries,
    saveLetter: saveSoloLetter,
    loadLocked: loadSoloLockedCells,
    lockCell: saveSoloLockedCell,
    loadHintsUsed: loadSoloHintsUsed,
    recordHintUsed: recordSoloHintUsed,
    loadElapsed: loadSoloElapsed,
    saveElapsed: saveSoloElapsed,
    clearForPuzzle: clearSoloEntriesForPuzzle,
  },
});
const repository = {
  fetchDaily: async () => PUZZLE,
  fetchById: async () => PUZZLE,
  listDailySummaries: async () => ({ items: [], hasMore: false }),
} as unknown as PuzzleRepository;

const letters = () =>
  [1, 2, 3].map((col) => document.querySelector<HTMLInputElement>(`input[data-row="0"][data-col="${col}"]`)?.value).join('|');

async function open(solved = true) {
  const service = fakeProgressSync();
  const validate = vi.fn(async () => ({ solved }));
  const rootRoute = createRootRoute();
  const route = createRoute({
    getParentRoute: () => rootRoute,
    path: '/',
    component: () => (
      <AuthProvider authClient={{ whoami: async () => null } as never} getPseudonym={() => 'Lapin 1'}>
        <PlayScreen
          puzzle={PUZZLE}
          puzzleRepository={repository}
          puzzleSolver={{ validate } as unknown as PuzzleSolver}
          soloEntriesStore={store}
          progressSyncService={service}
        />
      </AuthProvider>
    ),
  });
  const router = createRouter({ routeTree: rootRoute.addChildren([route]), history: createMemoryHistory() });
  render(<RouterProvider router={router} />);
  await waitFor(() => expect(document.querySelector('input[data-col="1"]')).not.toBeNull());
  const receive = (change: () => void, restarted = false) =>
    act(async () => {
      change();
      service.announce([{ puzzleId: PUZZLE.id, restarted }]);
    });
  return { service, validate, receive };
}

describe('PlayScreen — progress arriving while the grid is open (ADR-0126)', () => {
  beforeEach(() => localStorage.clear());
  afterEach(() => {
    vi.restoreAllMocks();
    localStorage.clear();
  });

  it('puts letters, erasures, locks and time in place, and leaves the cursor alone', async () => {
    saveSoloLetter(SESSION, PUZZLE.id, 0, 1, 'X');
    const { receive } = await open();
    const second = document.querySelector<HTMLInputElement>('input[data-col="2"]')!;
    act(() => second.focus());
    await receive(() => {
      saveSoloLetter(SESSION, PUZZLE.id, 0, 1, null);
      saveSoloLetter(SESSION, PUZZLE.id, 0, 3, 'C');
      saveSoloLockedCell(SESSION, PUZZLE.id, 0, 3);
      saveSoloElapsed(SESSION, PUZZLE.id, 125);
    });
    expect(letters()).toBe('||C');
    expect(document.querySelector('input[data-col="3"]')).toHaveAttribute('readonly');
    expect(screen.getAllByText(/2:05/).length).toBeGreaterThan(0);
    expect(second).toHaveFocus();
  });

  it('checks the grid when the last letter arrives, and ignores other grids', async () => {
    saveSoloLetter(SESSION, PUZZLE.id, 0, 1, 'A');
    const { receive, validate, service } = await open();
    act(() => service.announce([{ puzzleId: 'another', restarted: true }]));
    expect(validate).not.toHaveBeenCalled();
    await receive(() => {
      saveSoloLetter(SESSION, PUZZLE.id, 0, 2, 'B');
      saveSoloLetter(SESSION, PUZZLE.id, 0, 3, 'C');
    });
    expect(validate).toHaveBeenCalledTimes(1);
    expect(loadSoloLockedCells(SESSION, PUZZLE.id)).toHaveLength(3);
  });

  it('starts over, without the old time, when the grid was restarted elsewhere', async () => {
    const reload = vi.fn();
    vi.stubGlobal('location', { ...window.location, reload });
    saveSoloElapsed(SESSION, PUZZLE.id, 300);
    const { receive } = await open();
    await receive(
      () => replaceSoloPayload(SESSION, PUZZLE.id, { entries: [], lockedCells: [], hintsUsed: 0, elapsedSeconds: 7, restartedAt: 1 }),
      true,
    );
    expect(reload).toHaveBeenCalledTimes(1);
    // The page is still there for a moment, and its timer ticks.
    await act(() => new Promise((resolve) => setTimeout(resolve, 1100)));
    Object.defineProperty(document, 'visibilityState', { configurable: true, value: 'hidden' });
    document.dispatchEvent(new Event('visibilitychange'));
    expect(loadSoloPayload(SESSION, PUZZLE.id).elapsedSeconds).toBe(7);
    Object.defineProperty(document, 'visibilityState', { configurable: true, value: 'visible' });
    vi.unstubAllGlobals();
  });

  it('says at once that a full grid is wrong when it is opened again', async () => {
    for (const col of [1, 2, 3]) saveSoloLetter(SESSION, PUZZLE.id, 0, col, 'X');
    await open(false);
    expect(await screen.findByText(GRID_NOT_SOLVED_MESSAGE)).toBeInTheDocument();
  });

  it('opens a solved grid on its result, without checking it again', async () => {
    for (const col of [1, 2, 3]) {
      saveSoloLetter(SESSION, PUZZLE.id, 0, col, 'X');
      saveSoloLockedCell(SESSION, PUZZLE.id, 0, col);
    }
    const { validate } = await open();
    await act(async () => {});
    expect(validate).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Revoir la grille' }));
    expect(screen.queryByRole('dialog')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Voir les résultats' }));
    expect(screen.getByRole('dialog', { name: 'Grille terminée' })).toBeInTheDocument();
  });
});
