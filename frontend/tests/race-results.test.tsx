import { act, fireEvent, render, screen } from '@testing-library/react';
import { createMemoryHistory, createRootRoute, createRouter, RouterProvider } from '@tanstack/react-router';
import { useState } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { Puzzle } from '@/domain';
import type { Player, PlayerId, Pseudonym, RaceStanding, SessionId } from '@/domain/game';
import { AnnouncerProvider } from '@/ui/components/a11y/Announcer';
import { GridPicture } from '@/ui/page/GridPicture';
import { RaceResults, type RaceResultsProps } from '@/ui/v2/multiplayer/RaceResults';
import { expectAxeClean } from '@/test/a11y';

const NAMES = ['Mésange', 'Léa', 'Cam', 'Rouge-gorge', 'Pinson'];
const me = NAMES[1] as unknown as PlayerId;
const playerNamed = (name: string, seat: number): Player =>
  ({ playerId: name as unknown as PlayerId, sessionId: name as SessionId, pseudonym: name as Pseudonym, joinedAt: '', seat });
const startedAt = '2026-12-29T10:00:00Z';
const after = (seconds: number) => new Date(Date.parse(startedAt) + seconds * 1000).toISOString();
const racer = (seat: number, percent: number, rest: Partial<RaceStanding> = {}): RaceStanding =>
  ({ playerId: NAMES[seat] as unknown as PlayerId, pseudonym: NAMES[seat] as Pseudonym, seat, percent, rank: null, finishedAt: null, playing: true, ...rest });
const finisher = (seat: number, rank: number, seconds: number) => racer(seat, 100, { rank, finishedAt: after(seconds), playing: false });
const won = finisher(0, 1, 372);

const letter = (row: number, col: number) => ({ kind: 'letter', position: { row, col }, entry: '' }) as const;
// The first definition points at both words; the second at the word below alone.
const puzzle: Puzzle = {
  id: 'p1', title: 't', language: 'fr', width: 3, height: 2, hintsAllowed: 0, hintsRemaining: 0,
  cells: [
    { kind: 'definition', position: { row: 0, col: 0 }, clues: [{ text: 'Mot', arrow: 'right' }, { text: 'Bas', arrow: 'down-right' }] },
    letter(0, 1), letter(0, 2),
    { kind: 'definition', position: { row: 1, col: 0 }, clues: [{ text: 'Bas', arrow: 'right' }] },
    letter(1, 1), letter(1, 2),
  ],
};
const lower = [{ row: 1, column: 1, lockedBy: me }, { row: 1, column: 2, lockedBy: me }];

async function open(standings: readonly RaceStanding[], overrides: Partial<RaceResultsProps> = {}) {
  const props: RaceResultsProps = {
    race: { standings, nextStartAt: null }, startedAt, players: NAMES.slice(0, 3).map(playerNamed), currentPlayerId: me, isHost: false,
    puzzle, entries: [{ row: 0, column: 1, letter: 'O' }], lockedPositions: lower,
    onFinish: vi.fn(), onRematch: vi.fn(), onReturnToSalon: vi.fn(), onHome: vi.fn(), ...overrides,
  };
  let set: (changes: Partial<RaceResultsProps>) => void = () => {};
  function Page() {
    const [changes, setChanges] = useState<Partial<RaceResultsProps>>({});
    set = setChanges;
    return <AnnouncerProvider><RaceResults {...props} {...changes} /></AnnouncerProvider>;
  }
  const router = createRouter({ routeTree: createRootRoute({ component: Page }), history: createMemoryHistory() });
  const view = render(<RouterProvider router={router} />);
  await screen.findByRole('main');
  await act(async () => {});
  return { props, update: (race: RaceResultsProps['race'], clockOffsetMs = 0) => act(() => set({ race, clockOffsetMs })), ...view };
}

const rows = () => screen.getAllByRole('listitem').map((li) => li.textContent);
const buttons = () => screen.getAllByRole('button').map((b) => b.textContent);
const said = () => document.querySelector('[aria-live="polite"]')?.textContent;

describe('RaceResults', () => {
  afterEach(() => { vi.useRealTimers(); });

  it('names the winner in the title, which takes the focus, or nobody once their account is erased', async () => {
    const { unmount } = await open([won, racer(1, 49)]);
    expect(screen.getByRole('heading', { level: 1, name: 'Mésange a gagné' })).toHaveFocus();
    unmount();
    const mine = await open([finisher(1, 1, 372)]);
    expect(screen.getByRole('heading', { level: 1, name: 'Tu as gagné !' })).toHaveFocus();
    mine.unmount();
    await open([finisher(1, 2, 401)]);
    expect(screen.getByRole('heading', { level: 1, name: 'La course est gagnée' })).toBeInTheDocument();
  });

  it('lists who finished by place with their time, then the others by share, then who came after the win', async () => {
    await open([racer(2, 49), racer(4, 71, { playing: false }), finisher(1, 2, 401), won], { players: [0, 1, 2, 3].map((i) => playerNamed(NAMES[i]!, i)) });
    expect(rows()).toEqual(['1MMésange6 min 12', '2LToi6 min 41', 'PPinsonhors ligne71\u00a0%', 'CCam49\u00a0%', 'RRouge-gorgeprochaine course']);
    expect(screen.getAllByRole('listitem').map((li) => li.querySelector('[aria-hidden]')!.className.includes('dashed'))).toEqual([false, false, true, false, false]);
  });

  it('tightens the rows from five players on', async () => {
    const standings = [won, racer(1, 49), racer(2, 71), racer(3, 10)];
    const tight = () => screen.getByRole('list').className.includes('min-h_48px');
    const { unmount } = await open(standings);
    expect(tight()).toBe(false);
    unmount();
    await open(standings, { players: [playerNamed('Pinson', 4)] });
    expect(tight()).toBe(true);
  });

  it.each([
    [[won, racer(1, 49)], 'Tu n’as pas fini ta grille'],
    [[won, racer(1, 49), racer(2, 71)], 'Cam finit sa grille'],
    [[won, finisher(1, 2, 401), racer(2, 71), racer(3, 10)], 'Cam et Rouge-gorge finissent leur grille'],
    [[won, racer(1, 49), racer(2, 71), racer(3, 10), racer(4, 5)], '3 joueurs finissent leur grille'],
  ])('says who is still playing: %#', async (standings, line) => {
    await open(standings);
    expect(screen.getByText(line)).toBeInTheDocument();
    expect(screen.queryByRole('timer')).toBeNull();
  });

  it('counts down to the next race on the server’s clock', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true, now: Date.parse(after(500)) });
    await open([], { race: { standings: [won, finisher(1, 2, 401)], nextStartAt: after(505) }, clockOffsetMs: 4_000 });
    expect(screen.getByRole('timer')).toHaveTextContent('Prochaine course dans 9 s');
    await act(() => vi.advanceTimersByTimeAsync(12_100));
    expect(screen.getByRole('timer').textContent).toBe('\u00a0');
  });

  it('starts the countdown again for another time, from ten seconds at most whatever this device’s clock says, and never announces zero', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true, now: Date.parse(after(500)) });
    const standings = [finisher(1, 1, 372)];
    const { update } = await open([], { race: { standings, nextStartAt: after(498) } });
    expect([screen.getByRole('timer').textContent, said()]).toEqual(['\u00a0', '']);
    await update({ standings, nextStartAt: after(510) });
    await act(() => vi.advanceTimersByTimeAsync(4_000));
    expect(screen.getByRole('timer')).toHaveTextContent('dans 6 s');
    await update({ standings, nextStartAt: after(590) });
    expect(screen.getByRole('timer')).toHaveTextContent('dans 10 s');
  });

  it('gives who has not finished their grid back first, and the host the next race and the waiting room', async () => {
    const { props, unmount } = await open([won, racer(1, 49)], { isHost: true });
    expect(buttons()).toEqual(['Finir ma grille', 'Rejouer la course', 'Revenir au salon', 'Retour à l’accueil']);
    screen.getAllByRole('button').forEach((b) => fireEvent.click(b));
    for (const act of [props.onRematch, props.onFinish, props.onReturnToSalon, props.onHome]) expect(act).toHaveBeenCalledOnce();
    unmount();
    const guest = await open([won, finisher(1, 2, 401)]);
    expect(buttons()).toEqual(['Retour à l’accueil']);
    guest.unmount();
    await open([won, finisher(1, 2, 401)], { isHost: true });
    expect(buttons()).toEqual(['Rejouer la course', 'Revenir au salon', 'Retour à l’accueil']);
  });

  it.each([
    [racer(1, 49), true, 'Finir ma grille'],
    [racer(1, 49), false, 'Finir ma grille'],
    [finisher(1, 2, 401), true, 'Rejouer la course'],
  ])('colours one button, the one for me: %#', async (mine, isHost, label) => {
    await open([won, mine], { isHost });
    expect(screen.getAllByRole('button').filter((b) => b.className.includes('bg_ws.action ')).map((b) => b.textContent)).toEqual([label]);
  });

  it('has a flower only where every word is found, and everywhere once finished', async () => {
    const flowers = (root: HTMLElement) => [...root.querySelectorAll('[data-flower]')].map((f) => f.getAttribute('data-row'));
    const { container, unmount } = await open([won, racer(1, 49)]);
    expect(flowers(container)).toEqual(['1']);
    unmount();
    expect(flowers((await open([won, finisher(1, 2, 401)])).container)).toEqual(['0', '1']);
  });

  it.each([
    ['right', ['1,2', '1,3']],
    ['down', ['2,1', '3,1']],
    ['right-down', ['1,2', '2,2', '3,2']],
    ['down-right', ['2,1', '2,2', '2,3']],
  ] as const)('follows the arrow of a definition to its word: %s', (arrow, word) => {
    const cells = Array.from({ length: 16 }, (_, i) => (i === 5 ? { kind: 'definition', position: { row: 1, col: 1 }, clues: [{ text: 'Mot', arrow }] } as const : letter(Math.floor(i / 4), i % 4)));
    const flowered = (found: readonly string[]) => render(<GridPicture puzzle={{ ...puzzle, width: 4, height: 4, cells }} letters={[]} found={new Set(found)} />).container.querySelector('[data-flower]') !== null;
    expect([word, ...word.map((missing) => word.filter((cell) => cell !== missing))].map(flowered)).toEqual([true, ...word.map(() => false)]);
  });

  it('shows no grid to who came after the win, only when they leave, in a narrow column', async () => {
    const racing = await open([won, racer(1, 49)]);
    expect(screen.getByRole('link', { name: 'WordSparrow, accueil' })).toBeInTheDocument();
    racing.unmount();
    const { container } = await open([won, racer(2, 71)]);
    expect(screen.queryByRole('link', { name: 'WordSparrow, accueil' })).toBeNull();
    expect(container.querySelector('[data-picture]')).toBeNull();
    expect(screen.getByText('Tu pars à la prochaine course').parentElement).toHaveTextContent('Tu pars à la prochaine courseCam finit sa grille');
    expect(buttons()).toEqual(['Retour à l’accueil']);
  });

  it('says aloud my place and the countdown, once each, and its cancelling', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true, now: Date.parse(after(500)) });
    const { update } = await open([won, finisher(1, 2, 401), racer(2, 71)]);
    expect(said()).toBe('Tu finis 2e.');
    await update({ standings: [won, finisher(1, 2, 401), racer(2, 90)], nextStartAt: null });
    expect(said()).toBe('Tu finis 2e.');
    const over = { standings: [won, finisher(1, 2, 401), racer(2, 90, { playing: false })], nextStartAt: after(510) };
    await update(over);
    expect(said()).toBe('Prochaine course dans 10 secondes.');
    await act(() => vi.advanceTimersByTimeAsync(3_000));
    await update(over, -1_000);
    expect(said()).toBe('Prochaine course dans 10 secondes.');
    await update({ standings: [won, finisher(1, 2, 401), racer(2, 90)], nextStartAt: null });
    expect(said()).toBe('Cam finit sa grille');
  });

  it('is axe-clean (ADR-0050)', async () => {
    const { container } = await open([won, racer(1, 49), racer(2, 71, { playing: false })], { isHost: true });
    await expectAxeClean(container);
  });
});
