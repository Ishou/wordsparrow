import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { createMemoryHistory, createRootRoute, createRouter, RouterProvider } from '@tanstack/react-router';
import { useState } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { Puzzle } from '@/domain';
import type { Player, PlayerId, Pseudonym, RaceStanding, SessionId } from '@/domain/game';
import { AnnouncerProvider } from '@/ui/components/a11y/Announcer';
import { GiveUpSheet } from '@/ui/v2/multiplayer/RaceQuestions';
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

async function open(standings: readonly RaceStanding[], overrides: Partial<RaceResultsProps> = {}) {
  const props: RaceResultsProps = {
    state: standings.length === 0 || standings.some((s) => s.rank !== null) ? 'COMPLETED' : 'IN_PROGRESS',
    race: { standings, nextStartAt: null }, startedAt, players: NAMES.slice(0, 3).map(playerNamed), currentPlayerId: me, host: playerNamed('Mésange', 0), isHost: false, canStart: true,
    puzzle, entries: [{ row: 0, column: 1, letter: 'O' }],
    onFinish: vi.fn(), onGiveUp: vi.fn(), onRematch: vi.fn(), onReturnToSalon: vi.fn(), onHome: vi.fn(), ...overrides,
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
  return { props, set: (changes: Partial<RaceResultsProps>) => act(() => set(changes)), update: (race: RaceResultsProps['race'], clockOffsetMs = 0, state = props.state) => act(() => set({ race, clockOffsetMs, state })), ...view };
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
    await open([finisher(1, 2, 401)], { state: 'COMPLETED' });
    expect(screen.getByRole('heading', { level: 1, name: 'La course est gagnée' })).toBeInTheDocument();
  });

  it('opens the grid again for a player who finished it, never for one who did not', async () => {
    const onLook = vi.fn();
    for (const standing of [racer(1, 49), racer(1, 49, { playing: false, gaveUp: true })]) {
      const { unmount } = await open([won, standing], { onLook });
      expect(screen.queryByRole('button', { name: 'Revoir la grille' })).toBeNull();
      unmount();
    }
    await open([won, finisher(1, 2, 401)], { onLook });
    fireEvent.click(screen.getByRole('button', { name: 'Revoir la grille' }));
    expect(onLook).toHaveBeenCalledOnce();
  });

  it('says nothing again to who comes back from their grid, and finds them on its button', async () => {
    const { unmount } = await open([won, finisher(1, 2, 401)], { onLook: vi.fn() });
    expect(said()).toContain('Tu finis 2e.');
    unmount();
    await open([won, finisher(1, 2, 401)], { onLook: vi.fn(), returned: true });
    expect(said()).toBe('');
    expect(screen.getByRole('button', { name: 'Revoir la grille' })).toHaveFocus();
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
    expect(buttons()).toEqual(['Finir ma grille', 'Rejouer la course', 'Revenir au salon', 'Abandonner la course', 'Retour à l’accueil']);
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
    expect(screen.getAllByRole('button').filter((b) => b.className.includes(' c_ws.onTicket')).map((b) => b.textContent)).toEqual([label]);
  });

  it('shows the words of a grid only once finished: an empty board, in bud, until then', async () => {
    const drawn = (root: HTMLElement) => [root.querySelector('[data-picture]')!.querySelectorAll('[data-cell-state="empty"]').length, root.querySelectorAll('[data-flower]').length];
    const { container, unmount } = await open([won, racer(1, 49)]);
    expect(drawn(container)).toEqual([4, 0]);
    expect(container.querySelector('[data-floor]')).not.toHaveTextContent('O');
    unmount();
    const finished = await open([won, finisher(1, 2, 401)]);
    expect(drawn(finished.container)).toEqual([3, 1]);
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

  const quit = (seat: number, percent: number) => racer(seat, percent, { playing: false, gaveUp: true });
  const away = (seat: number, percent: number) => racer(seat, percent, { playing: false });
  const heading = () => screen.getByRole('heading', { level: 1 });
  const press = (name: string) => { const b = screen.getByRole('button', { name }); b.focus(); fireEvent.click(b); };
  // The dialog takes the focus a moment after it opens; closed before that, it may not give it back.
  const asked = () => waitFor(() => expect(screen.getByRole('alertdialog')).toHaveFocus());

  it('puts who gave up last, without a place nor a dashed face, while somebody plays or has won', async () => {
    const { unmount } = await open([quit(1, 80), racer(2, 10), quit(3, 90), away(4, 5)], { players: [] });
    expect(heading()).toHaveTextContent('Tu as abandonné');
    expect(rows()).toEqual(['CCam10\u00a0%', 'PPinsonhors ligne5\u00a0%', 'RRouge-gorgea abandonné', 'LToitu as abandonné']);
    expect(document.querySelectorAll('[class*="dashed"]')).toHaveLength(1);
    expect(document.querySelectorAll('[data-flower]')).toHaveLength(0);
    unmount();
    await open([quit(1, 80), won], { players: [] });
    expect(heading()).toHaveTextContent('Mésange a gagné');
    expect(rows()).toEqual(['1MMésange6 min 12', 'LToitu as abandonné']);
  });

  it('says that nobody finished, with the share of each, until somebody absent comes back', async () => {
    const over = { standings: [quit(1, 80), away(2, 71)], nextStartAt: new Date(Date.now() + 10_000).toISOString() };
    const { update } = await open([quit(1, 49), racer(2, 71)], { players: [] });
    await update(over);
    expect(heading()).toHaveTextContent('Personne n’a fini');
    expect(rows()).toEqual(['LToi80\u00a0%', 'CCamhors ligne71\u00a0%']);
    expect(said()).toBe('Personne n’a fini. Prochaine course dans 10 secondes.');
    await update({ standings: [quit(1, 49), racer(2, 71)], nextStartAt: null });
    expect(heading()).toHaveTextContent('Tu as abandonné');
    expect(screen.queryByRole('timer')).toBeNull();
    expect(said()).toBe('Cam finit sa grille');
    await update({ standings: [quit(1, 49), finisher(2, 1, 700)], nextStartAt: over.nextStartAt }, 0, 'COMPLETED');
    expect(said()).toMatch(/^Cam a gagné\. Prochaine course/);
  });

  it.each([
    ['Passer à la course suivante', 'Passer à la suivante', 'onRematch'],
    ['Revenir au salon', 'Revenir au salon', 'onReturnToSalon'],
  ] as const)('asks the host before a race nobody has won ends: %s', async (label, confirm, action) => {
    const { props } = await open([quit(1, 49), racer(2, 50), quit(3, 90)], { isHost: true });
    expect(buttons()).toEqual(['Passer à la course suivante', 'Revenir au salon', 'Retour à l’accueil']);
    press(label);
    expect(await screen.findByRole('alertdialog')).toHaveTextContent('Personne n’a encore gagné.');
    expect(screen.getByRole('alertdialog')).toHaveTextContent('Cam en est à 50 %.');
    await asked();
    fireEvent.click(screen.getByRole('button', { name: 'Continuer la course' }));
    await waitFor(() => expect(screen.getByRole('button', { name: label })).toHaveFocus());
    expect(props[action]).not.toHaveBeenCalled();
    press(label);
    await asked();
    fireEvent.click(within(screen.getByRole('alertdialog')).getByRole('button', { name: confirm }));
    expect(props[action]).toHaveBeenCalledOnce();
    await waitFor(() => expect(heading()).toHaveFocus());
  });

  it('takes the question back once the race is over, then asks nothing', async () => {
    const { props, update } = await open([quit(1, 49), racer(2, 49)], { isHost: true });
    press('Passer à la course suivante');
    expect(await screen.findByRole('alertdialog')).not.toHaveTextContent('en est à');
    await asked();
    await update({ standings: [quit(1, 49), quit(2, 49)], nextStartAt: null });
    await waitFor(() => expect(screen.queryByRole('alertdialog')).toBeNull());
    await waitFor(() => expect(heading()).toHaveFocus());
    expect(buttons()).toEqual(['Rejouer la course', 'Revenir au salon', 'Retour à l’accueil']);
    press('Rejouer la course');
    press('Revenir au salon');
    expect([props.onRematch, props.onReturnToSalon].map((f) => vi.mocked(f).mock.calls.length)).toEqual([1, 1]);
    await update({ standings: [quit(1, 49), racer(2, 49)], nextStartAt: null });
    expect(screen.queryByRole('alertdialog')).toBeNull();
    screen.getByRole('button', { name: 'Passer à la course suivante' }).focus();
    await update({ standings: [quit(1, 49), quit(2, 49)], nextStartAt: null });
    expect(heading()).toHaveFocus();
  });

  it('offers the next race to a host only while somebody else is there, and says who it waits for', async () => {
    const { set } = await open([won, finisher(1, 2, 401)], { isHost: true });
    screen.getByRole('button', { name: 'Rejouer la course' }).focus();
    await set({ canStart: false });
    expect(buttons()).toEqual(['Revenir au salon', 'Retour à l’accueil']);
    expect(heading()).toHaveFocus();
    expect(screen.getAllByText('En attente d’un autre joueur')).toHaveLength(2);
    expect(said()).toBe('En attente d’un autre joueur');
    await set({ canStart: false, race: { standings: [won, racer(1, 49)], nextStartAt: null } });
    expect(buttons()).toEqual(['Finir ma grille', 'Revenir au salon', 'Abandonner la course', 'Retour à l’accueil']);
    expect(screen.getByRole('heading', { level: 1 }).parentElement).toHaveTextContent('Tu n’as pas fini ta grille');
    await set({ canStart: false, race: { standings: [won, finisher(1, 2, 401)], nextStartAt: null }, isHost: false, onClaim: vi.fn() });
    expect(screen.getByRole('heading', { level: 1 }).parentElement).not.toHaveTextContent('En attente');
  });

  it('tells a guest that the host starts the next race once nothing counts down', async () => {
    const over = [won, finisher(1, 2, 401)];
    const soon = new Date(Date.now() + 10_000).toISOString();
    const { set } = await open(over);
    const line = () => heading().parentElement!.textContent.replace(heading().textContent, '');
    expect(line()).toBe('Mésange va lancer la course');
    expect(said()).toBe('Tu finis 2e. Mésange va lancer la course');
    await set({ race: { standings: over, nextStartAt: soon } });
    expect(line()).toBe('Prochaine course dans 10 s');
    await set({ race: { standings: [...over, racer(2, 50)], nextStartAt: null } });
    expect(line()).toBe('Cam finit sa grille');
    await set({ canStart: false });
    expect(line()).toBe('En attente d’un autre joueur');
    await set({ isHost: true });
    expect(line()).toBe('\u00a0');
    await set({ onClaim: vi.fn() });
    expect(line()).toBe('\u00a0');
  });

  it('asks before giving up after the win, then says it', async () => {
    const { props, update } = await open([won, racer(1, 49)]);
    press('Abandonner la course');
    expect((await screen.findByRole('alertdialog')).textContent).toBe('Abandonner la course ?Ta grille s’arrête à 49\u00a0%, et tu ne pourras pas la reprendre.AbandonnerContinuer ma grille');
    await asked();
    fireEvent.click(screen.getByRole('button', { name: 'Abandonner' }));
    expect(props.onGiveUp).toHaveBeenCalledOnce();
    await update({ standings: [won, quit(1, 49)], nextStartAt: null });
    expect(said()).toBe('Tu as abandonné. Mésange va lancer la course');
    await waitFor(() => expect(heading()).toHaveFocus());
    expect(buttons()).toEqual(['Retour à l’accueil']);
  });

  it.each([
    ['IN_PROGRESS', [racer(1, 49), away(2, 71)], true],
    ['IN_PROGRESS', [racer(1, 49), racer(2, 71)], false],
    ['COMPLETED', [won, racer(1, 49)], false],
  ] as const)('warns the last racer that the race stops without a winner: %#', (state, standings, alone) => {
    render(<GiveUpSheet open state={state} race={{ standings, nextStartAt: null }} currentPlayerId={me} onClose={vi.fn()} onConfirm={vi.fn()} />);
    expect(screen.queryByText(/sans vainqueur/) !== null).toBe(alone);
  });

  it('is axe-clean (ADR-0050)', async () => {
    const { container } = await open([won, racer(1, 49), racer(2, 71, { playing: false })], { isHost: true });
    await expectAxeClean(container);
  });
});
