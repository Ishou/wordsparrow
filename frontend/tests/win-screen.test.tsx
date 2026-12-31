import { fireEvent, render, renderHook, screen, waitFor, within } from '@testing-library/react';
import { createMemoryHistory, createRootRoute, createRouter, RouterProvider } from '@tanstack/react-router';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { DailySummary, PuzzleRepository } from '@/application';
import type { SoloEntriesStore } from '@/application/solo/SoloEntriesStore';
import type { Puzzle } from '@/domain';
import { expectAxeClean } from '@/test/a11y';
import { overBoard } from '@/ui/play/useFinale';
import { WinScreen, type WinScreenProps } from '@/ui/play/WinScreen';
import { useNextDaily } from '@/ui/play/useNextDaily';
import { finishedDay, nextGridLabel, nextOpening, shareText } from '@/ui/play/winText';
import { dayMonthFr, isoUtcDate, type DayInfo } from '@/ui/v2/dailyCalendarModel';
import { forgetAnimations, recordAnimations, type Played } from './fixtures/animations';
import { FRENCH, LETTERS } from './frenchGrid';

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

async function renderWin(overrides: Partial<WinScreenProps> = {}, items: ReadonlyArray<DailySummary> = [daily('today', 0), daily('open', 2)], context: Record<string, unknown> = {}) {
  const store = { ...storeWith(['today']), load: (id: string) => (id === 'today' ? [{ row: 0, column: 1, letter: 'Z' }] : []) } as unknown as SoloEntriesStore;
  const props: WinScreenProps = { puzzle: puzzleOf(), seconds: 872, puzzleRepository: repositoryOf(items), soloEntriesStore: store, onReplay: vi.fn(), onDismiss: vi.fn(), ...overrides };
  const router = createRouter({ routeTree: createRootRoute({ component: () => <main><WinScreen {...props} /></main> }), history: createMemoryHistory(), context });
  const view = render(<RouterProvider router={router} />);
  await screen.findByRole('dialog', { name: 'Grille terminée' });
  return { props, router, ...view };
}

describe('a grid just finished', () => {
  const finish = { from: { row: 0, col: 1 }, place: new DOMRect(-100, 40, 560, 560) };
  const startOf = (played: Played[], find: string) => played.find(({ element }) => element.matches(find))?.options.delay;
  afterEach(forgetAnimations);

  it('blooms from the last cell written, then the words and the bird come, all in one fete', async () => {
    const played = recordAnimations();
    const vibration = { load: () => 'wins' as const, set: vi.fn(), buzz: vi.fn() };
    await renderWin({ finish, vibration });
    const [near, far] = [...document.querySelectorAll('[data-green]')].map((el) => played.find(({ element }) => element === el)!.options.delay as number);
    expect(near).toBe(0);
    expect(far).toBeGreaterThan(near!);
    expect(startOf(played, 'h1')).toBe(0);
    expect(startOf(played, '[data-after]')).toBe(220);
    expect(startOf(played, '[data-bird]')).toBe(1180);
    expect(Math.max(...played.map(({ options }) => Number(options.delay) + Number(options.duration)))).toBe(1600);
    expect(vibration.buzz.mock.calls).toEqual([['grid']]);
  });

  const pressWith = (key: string) => (button: HTMLElement) => fireEvent.keyDown(button, { key });
  it.each([
    { how: 'press', press: (button: HTMLElement) => fireEvent.pointerDown(button) },
    { how: 'Enter', press: pressWith('Enter') },
    { how: 'space bar', press: pressWith(' ') },
  ])('is shown at once at the first $how, which presses nothing else', async ({ press }) => {
    const played = recordAnimations();
    const { props } = await renderWin({ finish });
    const replay = screen.getByRole('button', { name: 'Recommencer' });
    press(replay);
    fireEvent.click(replay);
    expect(played.length).toBeGreaterThan(5);
    expect(played.every(({ skipped }) => skipped)).toBe(true);
    expect(props.onReplay).not.toHaveBeenCalled();
    press(replay);
    fireEvent.click(replay);
    expect(props.onReplay).toHaveBeenCalledOnce();
  });

  it('is shown at once at any key, which leaves the next press alone', async () => {
    const played = recordAnimations();
    const { props } = await renderWin({ finish });
    const replay = screen.getByRole('button', { name: 'Recommencer' });
    fireEvent.keyDown(replay, { key: 'Tab' });
    expect(played.every(({ skipped }) => skipped)).toBe(true);
    fireEvent.click(replay);
    expect(props.onReplay).toHaveBeenCalledOnce();
  });

  it.each([{ why: 'opened again', given: {}, reduced: false }, { why: 'with reduced motion', given: { finish }, reduced: true }])('moves nothing when $why', async ({ given, reduced }) => {
    const played = recordAnimations({ reduced });
    await renderWin(given);
    expect(played).toEqual([]);
  });

  it('starts over the board, whatever its size', () => {
    const floor = { left: 10, top: 200, width: 125 };
    // Its cells take 100 of the 125, 12.5 on each side: twice as large, they cover the 200 of the board.
    expect(overBoard(floor, 0.8, new DOMRect(-50, 80, 200, 200))).toBe('translate(-22.5px, -145px) scale(2)');
    expect(overBoard({ left: 0, top: 0, width: 0 }, 0.8, new DOMRect(0, 0, 200, 200))).toBeUndefined();
    expect(overBoard(floor, 0.8, new DOMRect(0, 0, 0, 0))).toBeUndefined();
  });
});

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
    const { container } = await renderWin({ puzzle: { ...FRENCH, id: 'today' }, soloEntriesStore: { ...storeWith(['today']), load: () => LETTERS } as unknown as SoloEntriesStore });
    expect([...container.querySelectorAll('[data-picture] [data-cell-state="activeWord"]')].map((e) => e.textContent).join('')).toBe('JTROUEDO');
  });

  it('shows buds, without time, sharing or fete, for a grid finished with help', async () => {
    const played = recordAnimations();
    await renderWin({ helped: true, finish: { from: { row: 0, col: 1 }, place: new DOMRect(0, 0, 10, 10) } });
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Ta grille est en bourgeon');
    expect(document.querySelectorAll('[data-flower]')).toHaveLength(0);
    expect(document.querySelector('[data-tree]')).not.toBeNull();
    expect(screen.queryByText(/14 min 32/)).toBeNull();
    expect(screen.queryByRole('button', { name: /Partage/ })).toBeNull();
    expect(played).toEqual([]);
    forgetAnimations();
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

  it('says in the link that it comes from a player, where places are counted', async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    vi.stubGlobal('navigator', { ...navigator, clipboard: { writeText } });
    await renderWin({}, undefined, { winSharePlace: 'partage' });
    await waitFor(() => expect(screen.getByRole('button', { name: 'Partager mon temps' })).toBeEnabled());
    fireEvent.click(screen.getByRole('button', { name: 'Partager mon temps' }));
    await waitFor(() => expect(writeText).toHaveBeenCalledWith(expect.stringMatching(new RegExp(`/play\\?date=${daysAgo(0)}&de=partage$`))));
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

  it('says under the week when the next grid opens', async () => {
    await renderWin();
    const week = (await screen.findByRole('heading', { name: 'Cette semaine' })).closest('section')!;
    expect(within(week).getByText(`Nouvelle grille ${nextOpening(daysAgo(0), new Date())}`)).toBeInTheDocument();
    expect(document.body).not.toHaveTextContent('Tu es à jour');
  });

  it('says so to a player without any grid left to open, and only shows the calendar', async () => {
    await renderWin({}, [daily('today', 0), daily('locked', 20)]);
    expect(await screen.findByText(/^Tu es à jour, nouvelle grille /)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Voir le calendrier' })).toHaveAttribute('href', '/grilles');
    expect(screen.queryByRole('link', { name: 'Choisir une autre grille' })).toBeNull();
  });

  it('does not call a player up to date on a list cut short', async () => {
    const listDailySummaries = vi.fn().mockResolvedValueOnce({ items: [daily('today', 0)], hasMore: true }).mockRejectedValue(new Error('down'));
    await renderWin({ puzzleRepository: { ...repositoryOf([]), listDailySummaries } });
    expect(await screen.findByRole('link', { name: 'Choisir une autre grille' })).toBeInTheDocument();
    expect(document.body).not.toHaveTextContent('Tu es à jour');
  });

  it('leads from a custom grid to another one', async () => {
    await renderWin({ puzzle: puzzleOf({ confirmWords: true }) });
    expect(screen.getByText('Grille 2 × 2, en 14 min 32')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Nouvelle grille' })).toHaveAttribute('href', '/sur-mesure');
    expect(screen.queryByText('Cette semaine')).toBeNull();
    expect(document.body).not.toHaveTextContent(/nouvelle grille (demain|à)/i);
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

  // The grid opens at midnight UTC, which is not midnight for the player.
  it.each([
    ['Europe/Paris', '2026-12-27T19:00:00Z', 'demain'],
    ['Europe/Paris', '2026-12-27T23:30:00Z', 'à 1 h'],
    ['America/Montreal', '2026-12-27T15:00:00Z', 'à 19 h'],
    ['Asia/Kolkata', '2026-12-27T20:00:00Z', 'à 5 h 30'],
  ])('says when the next grid opens in %s at %s', (zone, now, when) => {
    vi.stubEnv('TZ', zone);
    expect(nextOpening('2026-12-27', new Date(now))).toBe(when);
    vi.unstubAllEnvs();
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

it('leads from a grid received to making one, which takes its place', async () => {
  const { router } = await renderWin({ puzzle: { ...puzzleOf(), authored: { authorName: 'Camille' } } });
  const link = await screen.findByRole('link', { name: 'Composer ma grille' });
  expect(link).toHaveAttribute('href', '/creer');
  fireEvent.click(link);
  await waitFor(() => expect(router.state.location.pathname).toBe('/creer'));
  expect(router.history.length).toBe(1);
});
