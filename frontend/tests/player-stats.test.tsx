import { act, render, screen, waitFor } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import type { DailySummary, PuzzleRepository } from '@/application';
import { averageTime, PlayerStats } from '@/ui/player/PlayerStats';
import { createInMemorySoloEntriesStore } from './fixtures/inMemorySoloEntriesStore';

const summary = (date: string): DailySummary => ({ id: date, date, gridNumber: 1, difficulty: null, totalLetterCells: 1 });
const puzzleRepository: PuzzleRepository = {
  fetchById: () => Promise.reject(new Error('unused')),
  fetchDaily: () => Promise.resolve(null),
  listDailySummaries: () => Promise.resolve({ items: ['2026-09-26', '2026-09-25', '2026-09-24'].map(summary), hasMore: false }),
};

describe('PlayerStats', () => {
  it('counts finished and started grids, and averages the known times', async () => {
    const store = createInMemorySoloEntriesStore();
    for (const [id, seconds] of [['2026-09-26', 600], ['2026-09-25', 1200]] as const) {
      store.lockCell(id, 0, 0);
      store.saveElapsed(id, seconds);
    }
    store.save('2026-09-24', 0, 0, 'A');
    const { container } = render(<PlayerStats puzzleRepository={puzzleRepository} soloEntriesStore={store} />);
    await waitFor(() => expect(container.querySelector('[aria-busy]')).toBeNull());
    expect([...container.querySelectorAll('dl > div')].map((figure) => figure.textContent)).toEqual(['grilles finies2', 'en moyenne15 min', 'à finir1']);
  });

  it('counts a grid finished with help, but not its time', async () => {
    const store = createInMemorySoloEntriesStore();
    for (const [id, seconds] of [['2026-09-26', 600], ['2026-09-25', 60]] as const) {
      store.lockCell(id, 0, 0);
      store.saveElapsed(id, seconds);
    }
    store.markHelped?.('2026-09-25');
    const { container } = render(<PlayerStats puzzleRepository={puzzleRepository} soloEntriesStore={store} />);
    await waitFor(() => expect(container.querySelector('[aria-busy]')).toBeNull());
    expect([...container.querySelectorAll('dl > div')].map((figure) => figure.textContent)).toEqual(['grilles finies2', 'en moyenne10 min', 'à finir0']);
  });

  it('names the figures while they are still being counted', async () => {
    const store = createInMemorySoloEntriesStore();
    store.save('2026-09-24', 0, 0, 'A');
    const { container } = render(<PlayerStats puzzleRepository={{ ...puzzleRepository }} soloEntriesStore={{ ...store, hasAnyProgress: () => true }} />);
    expect([...container.querySelectorAll('dl > div')].map((figure) => figure.textContent)).toEqual(['grilles finies', 'en moyenne', 'à finir']);
    expect(screen.getByRole('status')).toHaveTextContent('Chargement de tes grilles');
    await waitFor(() => expect(container.querySelector('dl')).toHaveTextContent('en moyenne–'));
  });

  it('shows nothing to a player without a single grid', async () => {
    const { container } = render(<PlayerStats puzzleRepository={puzzleRepository} soloEntriesStore={createInMemorySoloEntriesStore()} />);
    await waitFor(() => expect(container).toBeEmptyDOMElement());
  });

  it.each([
    [[], null],
    [[0, 0], null],
    [[20], '1 min'],
    [[0, 960], '16 min'],
    [[3900], '1 h 05'],
  ])('averages %j as %s', (times, text) => {
    expect(averageTime(times)).toBe(text);
  });

  it('keeps the figures only another device knew for the next visit', async () => {
    const store = createInMemorySoloEntriesStore();
    store.lockCell('2026-09-26', 0, 0);
    store.saveElapsed('2026-09-26', 900);
    let known = false;
    const late = { ...store, hasAnyProgress: () => known };
    const { container, unmount } = render(<PlayerStats puzzleRepository={puzzleRepository} soloEntriesStore={late} />);
    known = true;
    await act(async () => {});
    expect(container.textContent).toBe('');
    unmount();
    render(<PlayerStats puzzleRepository={puzzleRepository} soloEntriesStore={late} />);
    expect(await screen.findByText('15 min')).toBeTruthy();
  });
});
