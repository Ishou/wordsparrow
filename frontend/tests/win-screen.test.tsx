import { fireEvent, render, renderHook, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { DailySummary, PuzzleRepository } from '@/application';
import type { SoloEntriesStore } from '@/application/solo/SoloEntriesStore';
import { expectAxeClean } from '@/test/a11y';
import { WinScreen, type WinScreenProps } from '@/ui/play/WinScreen';
import { useNextDaily } from '@/ui/play/useNextDaily';
import { dayMonthFr, isoUtcDate } from '@/ui/v2/dailyCalendarModel';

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
    readTogether: (read: () => unknown) => read(),
    loadLockedCells: (id: string) => (solved.includes(id) ? cells : []),
  } as unknown as SoloEntriesStore;
}

function next(items: ReadonlyArray<DailySummary>, solved: ReadonlyArray<string>, isSubscriber = false) {
  const puzzleRepository = repositoryOf(items);
  const soloEntriesStore = storeWith(solved);
  return renderHook(() =>
    useNextDaily({ puzzleId: 'today', finished: true, isSubscriber, puzzleRepository, soloEntriesStore }),
  );
}

describe('useNextDaily', () => {
  it('offers the newest grid that is neither the current one nor already solved', async () => {
    const { result } = next([daily('today', 0), daily('solved', 1), daily('open', 2), daily('older', 3)], ['today', 'solved']);
    await waitFor(() => expect(result.current.next?.id).toBe('open'));
    expect(result.current.date).toBe(daysAgo(0));
  });

  it('never offers a locked grid to a free player, but does to a subscriber', async () => {
    const items = [daily('today', 0), daily('archive', 20)];
    const free = next(items, ['today']);
    await waitFor(() => expect(free.result.current.date).not.toBeNull());
    expect(free.result.current.next).toBeNull();

    const subscriber = next(items, ['today'], true);
    await waitFor(() => expect(subscriber.result.current.next?.id).toBe('archive'));
  });

  it('knows the date of a grid older than the first page of the list', async () => {
    const listDailySummaries = vi.fn()
      .mockResolvedValueOnce({ items: [daily('recent', 0)], hasMore: true })
      .mockResolvedValueOnce({ items: [daily('today', 60)], hasMore: false });
    const puzzleRepository = { ...repositoryOf([]), listDailySummaries };
    const soloEntriesStore = storeWith([]);
    const { result } = renderHook(() =>
      useNextDaily({ puzzleId: 'today', finished: true, isSubscriber: true, puzzleRepository, soloEntriesStore }),
    );
    await waitFor(() => expect(result.current.date).toBe(daysAgo(60)));
  });
});

function renderWin(overrides: Partial<WinScreenProps> = {}) {
  const props: WinScreenProps = {
    time: '04:12',
    nextLabel: 'Jouer la grille du 24 décembre',
    onNext: vi.fn(),
    share: { url: 'https://wordsparrow.test/play?date=2026-12-25', text: 'J’ai terminé la grille.' },
    onReplay: vi.fn(),
    onDismiss: vi.fn(),
    ...overrides,
  };
  return { props, ...render(<WinScreen {...props} />) };
}

describe('WinScreen', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('leads to another grid and keeps the restart apart', () => {
    const { props } = renderWin();
    fireEvent.click(screen.getByRole('button', { name: 'Jouer la grille du 24 décembre' }));
    expect(props.onNext).toHaveBeenCalledOnce();
    expect(props.onReplay).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Recommencer cette grille' }));
    expect(props.onReplay).toHaveBeenCalledOnce();
  });

  it('copies the result and its link, and says so', async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    vi.stubGlobal('navigator', { ...navigator, clipboard: { writeText } });
    renderWin();
    fireEvent.click(screen.getByRole('button', { name: 'Partager' }));
    await waitFor(() => expect(screen.getByRole('status')).toHaveTextContent('Lien copié'));
    expect(writeText).toHaveBeenCalledWith('J’ai terminé la grille.\nhttps://wordsparrow.test/play?date=2026-12-25');
  });

  it('hides the share button while the grid date is unknown', () => {
    renderWin({ share: undefined });
    expect(screen.queryByRole('button', { name: 'Partager' })).toBeNull();
  });

  it('is axe-clean', async () => {
    renderWin();
    await expectAxeClean(document);
  });
});

describe('dayMonthFr', () => {
  it('writes the first of the month the French way', () => {
    expect(dayMonthFr('2026-12-01')).toBe('1er décembre');
    expect(dayMonthFr('2026-12-24')).toBe('24 décembre');
  });
});
