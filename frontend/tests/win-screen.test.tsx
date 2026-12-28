import { fireEvent, render, renderHook, screen, waitFor } from '@testing-library/react';
import { createMemoryHistory, createRootRoute, createRouter, RouterProvider } from '@tanstack/react-router';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { DailySummary, PuzzleRepository } from '@/application';
import type { SoloEntriesStore } from '@/application/solo/SoloEntriesStore';
import type { Puzzle } from '@/domain';
import { expectAxeClean } from '@/test/a11y';
import { WinScreen, type WinScreenProps } from '@/ui/play/WinScreen';
import { useNextDaily } from '@/ui/play/useNextDaily';
import { finishedDay, nextGridLabel, shareText } from '@/ui/play/winText';
import { dayMonthFr, isoUtcDate, type DayInfo } from '@/ui/v2/dailyCalendarModel';

function daysAgo(n: number): string {
  return isoUtcDate(new Date(Date.now() - n * 86_400_000));
}
const daily = (id: string, age: number): DailySummary => ({
  id,
  date: daysAgo(age),
  gridNumber: 1,
  difficulty: null,
  totalLetterCells: 2,
});

function repositoryOf(items: ReadonlyArray<DailySummary>): PuzzleRepository {
  return {
    fetchById: () => Promise.reject(new Error('unused')),
    fetchDaily: () => Promise.reject(new Error('unused')),
    listDailySummaries: () => Promise.resolve({ items, hasMore: false }),
  };
}

function storeWith(solved: ReadonlyArray<string>): SoloEntriesStore {
  const cells = [{ row: 0, column: 1 }, { row: 1, column: 0 }];
  return {
    load: () => [],
    loadLockedCells: (id: string) => (solved.includes(id) ? cells : []),
  } as unknown as SoloEntriesStore;
}

function next(items: ReadonlyArray<DailySummary>, solved: ReadonlyArray<string>, isSubscriber = false) {
  const puzzleRepository = repositoryOf(items);
  const soloEntriesStore = storeWith(solved);
  return renderHook(() =>
    useNextDaily({ puzzleId: 'today', isSubscriber, puzzleRepository, soloEntriesStore }),
  );
}

describe('useNextDaily', () => {
  it('offers the newest grid that is neither the current one nor already solved', async () => {
    const { result } = next([daily('today', 0), daily('solved', 1), daily('open', 2), daily('older', 3)], ['today', 'solved']);
    await waitFor(() => expect(result.current.next?.summary.id).toBe('open'));
    expect(result.current.date).toBe(daysAgo(0));
  });

  it('never offers a locked grid to a free player, but does to a subscriber', async () => {
    const items = [daily('today', 0), daily('archive', 20)];
    const free = next(items, ['today']);
    await waitFor(() => expect(free.result.current.date).not.toBeNull());
    expect(free.result.current.next).toBeNull();

    const subscriber = next(items, ['today'], true);
    await waitFor(() => expect(subscriber.result.current.next?.summary.id).toBe('archive'));
  });

  it('knows the date of a grid older than the first page of the list', async () => {
    const listDailySummaries = vi.fn()
      .mockResolvedValueOnce({ items: [daily('recent', 0)], hasMore: true })
      .mockResolvedValueOnce({ items: [daily('today', 60)], hasMore: false });
    const puzzleRepository = { ...repositoryOf([]), listDailySummaries };
    const soloEntriesStore = storeWith([]);
    const { result } = renderHook(() =>
      useNextDaily({ puzzleId: 'today', isSubscriber: true, puzzleRepository, soloEntriesStore }),
    );
    await waitFor(() => expect(result.current.date).toBe(daysAgo(60)));
  });
});

const puzzleOf = (custom?: Puzzle['custom']): Puzzle => ({
  id: 'today', title: 't', language: 'fr', width: 2, height: 2, hintsAllowed: 0, hintsRemaining: 0, custom,
  cells: [
    { kind: 'definition', position: { row: 0, col: 0 }, clues: [{ text: 'Mot', arrow: 'right' }] },
    { kind: 'letter', position: { row: 0, col: 1 }, entry: '' },
    { kind: 'letter', position: { row: 1, col: 0 }, entry: '' },
    { kind: 'block', position: { row: 1, col: 1 } },
  ],
});

async function renderWin(overrides: Partial<WinScreenProps> = {}, items: ReadonlyArray<DailySummary> = [daily('today', 0), daily('open', 2)]) {
  const store = { ...storeWith(['today']), load: (id: string) => (id === 'today' ? [{ row: 0, column: 1, letter: 'Z' }] : []) } as unknown as SoloEntriesStore;
  const props: WinScreenProps = { puzzle: puzzleOf(), seconds: 872, celebrate: false, puzzleRepository: repositoryOf(items), soloEntriesStore: store, onReplay: vi.fn(), onDismiss: vi.fn(), ...overrides };
  const router = createRouter({ routeTree: createRootRoute({ component: () => <main><WinScreen {...props} /></main> }), history: createMemoryHistory() });
  const view = render(<RouterProvider router={router} />);
  await screen.findByRole('dialog', { name: 'Grille terminée' });
  return { props, ...view };
}

describe('WinScreen', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('says which day was finished, in how long, and leads to the next grid', async () => {
    await renderWin();
    expect(screen.getByRole('heading', { level: 1, name: 'Ta grille a fleuri' })).toBeInTheDocument();
    expect(await screen.findByText(`${finishedDay(daysAgo(0), daysAgo(0))}, en 14 min 32`)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /^Jouer / })).toHaveAttribute('href', `/play?date=${daysAgo(2)}`);
    expect(screen.getByRole('link', { name: /aujourd’hui.*terminée/ })).toBeInTheDocument();
  });

  it('draws the letters played', async () => {
    const { container } = await renderWin();
    expect([...container.querySelectorAll('text')].map((e) => e.textContent)).toEqual(['Z', '']);
  });

  it('keeps the grid and the restart within reach', async () => {
    const { props } = await renderWin();
    fireEvent.click(screen.getByRole('button', { name: 'Revoir la grille' }));
    expect(props.onDismiss).toHaveBeenCalledOnce();
    expect(props.onReplay).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Recommencer' }));
    expect(props.onReplay).toHaveBeenCalledOnce();
  });

  it('copies the result and its link, and says so', async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    vi.stubGlobal('navigator', { ...navigator, clipboard: { writeText } });
    await renderWin();
    await waitFor(() => expect(screen.getByRole('button', { name: 'Partager mon temps' })).toBeEnabled());
    fireEvent.click(screen.getByRole('button', { name: 'Partager mon temps' }));
    await waitFor(() => expect(screen.getByRole('status')).toHaveTextContent('Lien copié'));
    expect(writeText).toHaveBeenCalledWith(`${shareText(daysAgo(0), 872)}\n${window.location.origin}/play?date=${daysAgo(0)}`);
  });

  it('shows no time when none was recorded', async () => {
    await renderWin({ seconds: 0 });
    expect(await screen.findByText(finishedDay(daysAgo(0), daysAgo(0)))).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Partager la grille' })).toBeInTheDocument();
    expect(document.body).not.toHaveTextContent(/0 s/);
  });

  it('still offers the calendar when the grids cannot be listed', async () => {
    await renderWin({ puzzleRepository: { ...repositoryOf([]), listDailySummaries: () => Promise.reject(new Error('down')) } });
    expect(await screen.findByRole('link', { name: 'Choisir une autre grille' })).toHaveAttribute('href', '/grilles');
    expect(screen.getByText('En 14 min 32')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Partager/ })).toBeNull();
    expect(screen.queryByText('Cette semaine')).toBeNull();
  });

  it('leads from a custom grid to another one', async () => {
    await renderWin({ puzzle: puzzleOf({ confirmWords: true }) });
    expect(screen.getByText('Grille 2 × 2, en 14 min 32')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Nouvelle grille' })).toHaveAttribute('href', '/sur-mesure');
    expect(screen.queryByText('Cette semaine')).toBeNull();
  });

  it('is axe-clean', async () => {
    await renderWin();
    await screen.findByRole('link', { name: /^Jouer / });
    await expectAxeClean(document);
  });
});

describe('the words of a finished grid', () => {
  const info = (date: string, status: DayInfo['status'], today = false): DayInfo => ({ summary: { ...daily('x', 0), date }, status, filled: 0, today });

  it.each([
    [info('2026-12-27', 'new', true), 'Jouer la grille du jour'],
    [info('2026-12-27', 'progress', true), 'Finir la grille du jour'],
    [info('2026-12-26', 'progress'), 'Finir samedi 26'],
    [info('2026-12-25', 'new'), 'Jouer vendredi 25'],
    [info('2026-12-20', 'new'), 'Jouer la grille du 20 décembre'],
    [info('2026-12-01', 'progress'), 'Finir la grille du 1er décembre'],
  ])('names the next grid', (day, label) => {
    expect(nextGridLabel(day, '2026-12-27')).toBe(label);
  });

  it('gives an older day its month', () => {
    expect(finishedDay('2026-12-21', '2026-12-27')).toBe('Lundi 21');
    expect(finishedDay('2026-12-20', '2026-12-27')).toBe('Dimanche 20 décembre');
  });

  it('shares a time only when there is one', () => {
    expect(shareText('2026-12-25', 872)).toBe('J’ai terminé la grille du 25 décembre en 14 min 32 sur WordSparrow.');
    expect(shareText('2026-12-25', 0)).toBe('J’ai terminé la grille du 25 décembre sur WordSparrow.');
  });
});

describe('dayMonthFr', () => {
  it('writes the first of the month the French way', () => {
    expect(dayMonthFr('2026-12-01')).toBe('1er décembre');
    expect(dayMonthFr('2026-12-24')).toBe('24 décembre');
  });
});
