import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { RouterProvider, createMemoryHistory, createRootRoute, createRoute, createRouter } from '@tanstack/react-router';
import { useState, type ReactNode } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('@/ui/lib/shareInvite', () => ({ shareOrCopyInviteUrl: vi.fn(async () => 'copied' as const) }));

import type { LobbySummary } from '@/application/game';
import type { LobbyId } from '@/domain/game';
import { expectAxeClean } from '@/test/a11y';
import { Toast, ToastProvider } from '@/ui/components/primitives';
import { GameActions } from '@/ui/grids/GameActions';
import { GameCard } from '@/ui/grids/GameCard';
import { gameDay, gameDetail, gameName, playingWith, sortGames, withOwnerSeated } from '@/ui/grids/gamesModel';
import { shareOrCopyInviteUrl } from '@/ui/lib/shareInvite';

const NOW = new Date('2026-12-28T15:00:00');
const at = (day: string) => new Date(`2026-${day}T12:00:00`).toISOString();
const players = (...others: string[]) => [{ pseudonym: 'Mésange', self: true }, ...others.map((pseudonym) => ({ pseudonym, self: false }))];

const game = (over: Partial<LobbySummary> = {}): LobbySummary => ({
  id: 'AAAA1111BBBB2222CCCC3333' as LobbyId,
  code: 'A2B3C4',
  state: 'IN_PROGRESS',
  gridConfig: { width: 7, height: 7 },
  playerCount: 3,
  connectedCount: 2,
  lastActivityAt: at('12-27'),
  progress: { solvedCells: 12, totalCells: 50 },
  players: players('Léa', 'Tom'),
  ...over,
});

function show(node: ReactNode) {
  const root = createRootRoute();
  const router = createRouter({
    routeTree: root.addChildren([
      createRoute({ getParentRoute: () => root, path: '/', component: () => <ToastProvider><main id="main-content" tabIndex={-1}><h1>Page</h1>{node}</main><Toast /></ToastProvider> }),
      createRoute({ getParentRoute: () => root, path: '/lobby/$lobbyId', component: () => <p>la partie</p> }),
    ]),
    history: createMemoryHistory({ initialEntries: ['/'] }),
  });
  return { router, view: render(<RouterProvider router={router as never} />) };
}

beforeEach(() => vi.setSystemTime(NOW));
afterEach(() => { vi.useRealTimers(); vi.clearAllMocks(); });

describe('the name and detail of a game', () => {
  it.each([
    [players('Léa'), 'Avec Léa'],
    [players('Léa', 'Tom'), 'Avec Léa et Tom'],
    [players('Léa', 'Tom', 'Ana'), 'Avec Léa, Tom et Ana'],
    [players('Léa', 'Tom', 'Ana', 'Noé'), 'Avec Léa, Tom et 2 autres'],
    [players(), 'Juste toi'],
    [undefined, 'Partie à 3'],
  ])('names a game after the others (%#)', (seats, name) => {
    expect(gameName(game({ players: seats }))).toBe(name);
  });

  it('keeps the title a game was given', () => {
    expect(gameName(game({ title: 'Grille du soir' }))).toBe('Grille du soir');
  });

  it('says less where there is room for one line', () => {
    const of = (over: Partial<LobbySummary>) => gameDetail(game({ lastActivityAt: at('10-05'), ...over }), NOW, true);
    expect(of({})).toBe('24 %, 5 oct.');
    expect(of({ stillToFinish: true })).toBe('course, 24 %');
    expect(of({ stillToFinish: true, state: 'COMPLETED' })).toBe('course gagnée');
    expect(of({ state: 'WAITING' })).toBe('pas encore lancée');
    expect(of({ state: 'WAITING', ownerless: true })).toBe('sans hôte');
  });

  it.each([['12-28', 'aujourd’hui'], ['12-27', 'hier'], ['12-22', 'mardi 22'], ['12-21', '21 décembre'], ['06-28', '28 juin']])('says %s as %s', (day, text) => {
    expect(gameDay(at(day), NOW)).toBe(text);
  });

  it('says how far a game is, and when it was last played', () => {
    expect(gameDetail(game(), NOW)).toBe('24 %, hier');
    expect(gameDetail(game({ ownerless: true }), NOW)).toBe('24 %, sans hôte');
    expect(gameDetail(game({ state: 'WAITING' }), NOW)).toBe('pas encore lancée, hier');
    expect(gameDetail(game({ state: 'COMPLETED' }), NOW)).toBe('finie, hier');
    expect(gameDetail(game({ progress: { solvedCells: 0, totalCells: 0 } }), NOW)).toBe('0 %, hier');
  });

  it('separates finished games, last played first', () => {
    const older = game({ lastActivityAt: at('12-20') });
    const latest = game();
    const done = game({ state: 'COMPLETED' });
    expect(sortGames([done, older, latest], NOW)).toEqual({ current: [latest, older], finished: [done] });
  });

  it('drops a finished game after seven days, never one under way', () => {
    const recent = game({ state: 'COMPLETED', lastActivityAt: at('12-22') });
    const old = game({ state: 'COMPLETED', lastActivityAt: at('12-20') });
    const paused = game({ lastActivityAt: at('06-28') });
    expect(sortGames([recent, old, paused], NOW)).toEqual({ current: [paused], finished: [recent] });
  });
});

describe('a race in the lists', () => {
  const under = game({ stillToFinish: true });
  const won = game({ state: 'COMPLETED', stillToFinish: true });
  const over = game({ state: 'COMPLETED', stillToFinish: false });

  it.each([
    [under, 'course, 24 %, hier'],
    [game({ stillToFinish: true, ownerless: true }), 'course, 24 %, sans hôte'],
    [game({ stillToFinish: false }), 'course en cours, hier'],
    [won, 'course gagnée, tu peux finir'],
    [over, 'course finie, hier'],
    [game({ state: 'WAITING', stillToFinish: false }), 'pas encore lancée, hier'],
    [game({ state: 'COMPLETED', stillToFinish: false }), 'course finie', true],
    [game({ stillToFinish: true, ownerless: true }), 'course, sans hôte', true],
  ])('says it is one, and what is left to do (%#)', (race, detail, short = false) => {
    expect(gameDetail(race, NOW, short)).toBe(detail);
  });

  it('stays among the games to finish once won, for as long as I have not', () => {
    const forgotten = game({ state: 'COMPLETED', stillToFinish: true, lastActivityAt: at('06-28') });
    expect(sortGames([forgotten, over, won], NOW)).toEqual({ current: [won, forgotten], finished: [over] });
  });

  it('opens when won though its host has left: nobody needs one to finish', async () => {
    show(<GameCard game={{ ...won, ownerless: true }} now={NOW} onClaim={vi.fn()} onLeave={vi.fn()} />);
    expect(await screen.findByRole('link', { name: 'Avec Léa et Tom course gagnée, tu peux finir' })).toBeInTheDocument();
  });
});

describe('withOwnerSeated', () => {
  it('names the owner of a game everybody left, and nobody else', () => {
    expect(withOwnerSeated(game({ owned: true, players: [] }), 'Mésange').players).toEqual([{ pseudonym: 'Mésange', self: true }]);
    expect(withOwnerSeated(game({ owned: false, players: [] }), 'Mésange').players).toEqual([]);
    expect(withOwnerSeated(game({ owned: true, players: undefined }), 'Mésange').players).toBeUndefined();
  });
});

describe('GameCard', () => {
  it('opens the game, the player first and each one in the colour of their seat', async () => {
    show(<GameCard game={game({ players: [{ pseudonym: 'Léa', self: false }, { pseudonym: 'Mésange', self: true }] })} now={NOW} onClaim={vi.fn()} onLeave={vi.fn()} />);
    const row = await screen.findByRole('link', { name: 'Avec Léa 24 %, hier' });
    expect(row).toHaveAttribute('href', '/lobby/AAAA1111BBBB2222CCCC3333');
    expect(within(row).getByText('M').style.getPropertyValue('--seat')).toContain('seat1');
    expect(within(row).getByText('L').style.getPropertyValue('--seat')).toContain('seat0');
  });

  it('claims an unfinished game without a host, and only opens a finished one', async () => {
    const onClaim = vi.fn();
    const { view } = show(<GameCard game={game({ ownerless: true })} now={NOW} onClaim={onClaim} onLeave={vi.fn()} />);
    fireEvent.click(await screen.findByRole('button', { name: /sans hôte/ }));
    expect(onClaim).toHaveBeenCalledWith('AAAA1111BBBB2222CCCC3333');
    view.unmount();
    show(<GameCard game={game({ ownerless: true, state: 'COMPLETED' })} now={NOW} onClaim={onClaim} onLeave={vi.fn()} />);
    expect(await screen.findByRole('link', { name: /Avec Léa et Tom/ })).toBeInTheDocument();
  });
});

describe('GameActions', () => {
  // The menu and the question take the focus one frame after they open; answered sooner, as no player can, they do not give it back.
  async function choose(name: string) {
    fireEvent.click(await screen.findByRole('button', { name: 'Avec Léa : inviter ou quitter' }));
    const item = await screen.findByRole('menuitem', { name });
    await waitFor(() => expect(screen.getByRole('menu')).toHaveFocus());
    fireEvent.pointerDown(item);
    await waitFor(() => expect(item).toHaveAttribute('data-highlighted'));
    fireEvent.click(item);
  }
  async function question() {
    const dialog = await screen.findByRole('alertdialog');
    await waitFor(() => expect(dialog).toHaveFocus());
    return dialog;
  }
  const actions = (over: Partial<LobbySummary> = {}, onLeave = vi.fn(async () => {})) => {
    const shown = show(<GameActions game={game(over)} name="Avec Léa" onLeave={onLeave} />);
    return { ...shown, onLeave };
  };

  it('shares the link of the game', async () => {
    actions();
    await choose('Inviter');
    expect(shareOrCopyInviteUrl).toHaveBeenCalledWith(`${window.location.origin}/join/A2B3C4`);
    expect(await screen.findByText('Lien copié')).toBeInTheDocument();
  });

  it('says that it deletes a game played alone, and does nothing when cancelled', async () => {
    const { onLeave, view } = actions({ playerCount: 1 });
    await choose('Supprimer');
    const dialog = await screen.findByRole('alertdialog');
    await expectAxeClean(view.baseElement);
    fireEvent.click(within(dialog).getByRole('button', { name: 'Annuler' }));
    await waitFor(() => expect(screen.queryByRole('alertdialog')).toBeNull());
    await waitFor(() => expect(screen.getByRole('button', { name: 'Avec Léa : inviter ou quitter' })).toHaveFocus());
    expect(onLeave).not.toHaveBeenCalled();
  });

  it('is a cancel to press beside the question, except while the game is being left', async () => {
    const onLeave = vi.fn(() => new Promise<void>(() => {}));
    actions({}, onLeave);
    const backdrop = () => document.querySelector('[data-scope="dialog"][data-part="backdrop"]');
    await choose('Quitter');
    await screen.findByRole('alertdialog');
    // The dialog listens to the page some time after it opens, so press until it answers.
    await waitFor(() => {
      const beside = backdrop();
      if (beside) fireEvent.pointerDown(beside);
      expect(screen.queryByRole('alertdialog')).toBeNull();
    });
    expect(onLeave).not.toHaveBeenCalled();

    await choose('Quitter');
    const dialog = await screen.findByRole('alertdialog');
    fireEvent.click(within(dialog).getByRole('button', { name: 'Quitter' }));
    for (let press = 0; press < 5; press += 1) {
      fireEvent.pointerDown(backdrop()!);
      await act(() => new Promise((resolve) => setTimeout(resolve, 20)));
    }
    expect(dialog).toHaveAttribute('data-state', 'open');
  });

  it.each([['while the question goes away', 0], ['later', 50]])('leaves the focus on the page when the row of the game goes %s', async (_when, wait) => {
    let read = () => {};
    function Games() {
      const [gone, setGone] = useState(false);
      read = () => setGone(true);
      return gone ? null : <GameActions game={game()} name="Avec Léa" onLeave={async () => {}} />;
    }
    show(<Games />);
    await choose('Quitter');
    fireEvent.click(within(await question()).getByRole('button', { name: 'Quitter' }));
    await act(() => new Promise((resolve) => setTimeout(resolve, wait)));
    act(() => read());
    await waitFor(() => expect(screen.getByRole('main')).toHaveFocus());
  });

  it('leaves the focus on the page when the row of the game goes under an open question', async () => {
    let read = () => {};
    function Games() {
      const [gone, setGone] = useState(false);
      read = () => setGone(true);
      return gone ? null : <GameActions game={game()} name="Avec Léa" onLeave={async () => {}} />;
    }
    show(<Games />);
    await choose('Quitter');
    const dialog = await question();
    act(() => within(dialog).getByRole('button', { name: 'Annuler' }).focus());
    act(() => read());
    await waitFor(() => expect(screen.getByRole('main')).toHaveFocus());
    await act(() => new Promise((resolve) => setTimeout(resolve, 50)));
    expect(screen.getByRole('main')).toHaveFocus();
  });

  it('gives the focus back to the button when a game still there is kept after all', async () => {
    actions();
    await choose('Quitter');
    fireEvent.click(within(await question()).getByRole('button', { name: 'Quitter' }));
    await waitFor(() => expect(screen.getByRole('main')).toHaveFocus());
    await choose('Quitter');
    const dialog = await question();
    fireEvent.keyDown(dialog, { key: 'Escape' });
    await waitFor(() => expect(screen.getByRole('button', { name: 'Avec Léa : inviter ou quitter' })).toHaveFocus());
  });

  it('leaves once, and stays open for a retry when that fails', async () => {
    let fail: (cause: Error) => void = () => {};
    const onLeave = vi.fn(() => new Promise<void>((_, reject) => { fail = reject; }));
    actions({}, onLeave);
    await choose('Quitter');
    const dialog = await screen.findByRole('alertdialog');
    const leave = within(dialog).getByRole('button', { name: 'Quitter' });
    act(() => { leave.focus(); leave.click(); });
    expect(leave).toHaveAttribute('aria-disabled', 'true');
    expect(leave).toBeEnabled();
    fireEvent.click(leave);
    fireEvent.click(within(dialog).getByRole('button', { name: 'Annuler' }));
    expect(onLeave).toHaveBeenCalledTimes(1);
    expect(dialog).toHaveAttribute('data-state', 'open');
    expect(leave).toHaveFocus();
    await act(async () => fail(new Error('boom')));
    expect(await screen.findByText('Impossible de quitter la partie. Réessaie.')).toBeInTheDocument();
    expect(leave).not.toHaveAttribute('aria-disabled');
    expect(leave).toHaveFocus();
  });

  it('does not invite to a finished game', async () => {
    actions({ state: 'COMPLETED' });
    fireEvent.click(await screen.findByRole('button', { name: 'Avec Léa : inviter ou quitter' }));
    await screen.findByRole('menuitem', { name: 'Quitter' });
    expect(screen.queryByRole('menuitem', { name: 'Inviter' })).toBeNull();
  });
});

describe('playingWith', () => {
  it.each([
    [[], 'Juste toi'],
    [['Léa'], 'Avec Léa'],
    [['Léa', 'Tom'], 'Avec Léa et Tom'],
    [['Léa', 'Tom', 'Ana'], 'Avec Léa et 2 autres'],
  ])('names %j in one short line', (others, line) => {
    expect(playingWith(others)).toBe(line);
  });
});
