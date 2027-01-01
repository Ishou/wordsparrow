import { fireEvent, render, screen } from '@testing-library/react';
import { createMemoryHistory, createRootRoute, createRouter, RouterProvider } from '@tanstack/react-router';
import { describe, expect, it, vi } from 'vitest';
import type { Puzzle } from '@/domain';
import type { Instant, Player, PlayerId, Pseudonym, SessionId } from '@/domain/game';
import { ResultatsScreen, type ResultatsScreenProps } from '@/ui/v2/multiplayer/ResultatsScreen';
import { expectAxeClean } from '@/test/a11y';

const ownerId = '0190e3a4-7a2c-7c9e-8f1a-9b2d3e4f5a6b' as SessionId;
const guestId = '0190e3a4-7a2c-7c9e-8f1a-9b2d3e4f5a6c' as SessionId;
// Anon: playerId equals sessionId (ADR-0066 (e)); score and colour tally by playerId.
const ownerPlayerId = ownerId as unknown as PlayerId;
const guestPlayerId = guestId as unknown as PlayerId;

const players: ReadonlyArray<Player> = [
  { playerId: ownerPlayerId, sessionId: ownerId, pseudonym: 'Léa' as Pseudonym, joinedAt: '2026-06-27T15:30:00Z' as Instant },
  { playerId: guestPlayerId, sessionId: guestId, pseudonym: 'Amie' as Pseudonym, joinedAt: '2026-06-27T15:31:00Z' as Instant },
];

const puzzle: Puzzle = {
  id: 'p1', title: 't', language: 'fr', width: 3, height: 1, hintsAllowed: 0, hintsRemaining: 0,
  cells: [
    { kind: 'definition', position: { row: 0, col: 0 }, clues: [{ text: 'Mot', arrow: 'right' }] },
    { kind: 'letter', position: { row: 0, col: 1 }, entry: '' },
    { kind: 'letter', position: { row: 0, col: 2 }, entry: '' },
  ],
};
const found = (counts: ReadonlyArray<readonly [PlayerId, number]>) => counts.flatMap(([lockedBy, n], row) => Array.from({ length: n }, (_, column) => ({ row, column, lockedBy })));

async function renderResultats(overrides: Partial<ResultatsScreenProps> = {}) {
  const props: ResultatsScreenProps = {
    durationMs: 444_000,
    puzzle,
    entries: [{ row: 0, column: 1, letter: 'O' }, { row: 0, column: 2, letter: 'R' }],
    players,
    currentPlayerId: guestPlayerId,
    host: players[0],
    lockedPositions: [],
    secondsUntilRematch: 10,
    isHost: false,
    onRematchNow: vi.fn(),
    onCancelRematch: vi.fn(),
    onHome: vi.fn(),
    ...overrides,
  };
  const router = createRouter({ routeTree: createRootRoute({ component: () => <ResultatsScreen {...props} /> }), history: createMemoryHistory() });
  const view = render(<RouterProvider router={router} />);
  await screen.findByRole('main');
  return { props, ...view };
}

const rows = () => screen.getAllByRole('listitem').map((li) => li.textContent);

describe('v2 ResultatsScreen', () => {
  it('says the grid is done and in how long', async () => {
    await renderResultats();
    expect(screen.getByRole('heading', { level: 1, name: 'Fleurie ensemble' })).toBeInTheDocument();
    expect(screen.getByText('Résolue en 7 min 24')).toBeInTheDocument();
  });

  it('shows no time nor letter count the server did not give', async () => {
    await renderResultats({ durationMs: null });
    expect(screen.queryByText(/Résolue en/)).toBeNull();
    expect(screen.queryByText(/lettre/)).toBeNull();
  });

  it('ranks the players by letters found, the player as « Toi »', async () => {
    await renderResultats({ lockedPositions: found([[ownerPlayerId, 1], [guestPlayerId, 2]]) });
    expect(rows()).toEqual(['AToi2 lettres', 'LLéaHôte1 lettre']);
  });

  it('orders players with as many letters by seat', async () => {
    const seated = [{ ...players[0], seat: 5 }, { ...players[1], seat: 2 }];
    await renderResultats({ players: seated, host: seated[0], lockedPositions: found([[ownerPlayerId, 2], [guestPlayerId, 2]]) });
    expect(rows()).toEqual(['AToi2 lettres', 'LLéaHôte2 lettres']);
  });

  it('draws the grid with each finder’s colour, and none for a player who left', async () => {
    const { container } = await renderResultats({
      lockedPositions: [{ row: 0, column: 1, lockedBy: guestPlayerId }, { row: 0, column: 2, lockedBy: 'gone' as PlayerId }],
    });
    const cells = [...container.querySelectorAll('[data-floor] [data-cell]')];
    expect(cells.map((c) => [c.textContent, c.getAttribute('data-seat')])).toEqual([['O', '1'], ['R', null]]);
  });

  it('counts down to the next game for everyone, until it is due (ADR-0113)', async () => {
    const { unmount } = await renderResultats({ secondsUntilRematch: 7 });
    expect(screen.getByRole('timer')).toHaveTextContent('Nouvelle partie dans 7 s');
    unmount();
    await renderResultats({ secondsUntilRematch: 0 });
    expect(screen.queryByText(/Nouvelle partie/)).toBeNull();
  });

  it('tells a guest who they wait for once nothing counts down, unless the game has no host', async () => {
    const lineOf = async (overrides: Partial<ResultatsScreenProps>) => {
      const { unmount } = await renderResultats({ secondsUntilRematch: 0, ...overrides });
      const line = screen.getByRole('timer').textContent;
      unmount();
      return line;
    };
    expect(await lineOf({})).toBe('Léa va lancer la partie');
    expect(await lineOf({ players: players.slice(1), host: undefined })).toBe('L’hôte va lancer la partie');
    expect(await lineOf({ secondsUntilRematch: 3 })).toBe('Nouvelle partie dans 3 s');
    expect(await lineOf({ isHost: true })).toBe('\u00a0');
    expect(await lineOf({ onClaim: vi.fn() })).toBe('\u00a0');
    expect(await lineOf({ secondsUntilRematch: 3, onClaim: vi.fn() })).toBe('\u00a0');
  });

  it('lets the host alone restart or go back to the room', async () => {
    const { props, unmount } = await renderResultats({ isHost: true });
    fireEvent.click(screen.getByRole('button', { name: 'Rejouer ensemble' }));
    expect(props.onRematchNow).toHaveBeenCalledOnce();
    fireEvent.click(screen.getByRole('button', { name: 'Revenir au salon' }));
    expect(props.onCancelRematch).toHaveBeenCalledOnce();
    unmount();
    const guest = await renderResultats();
    expect(screen.getAllByRole('button')).toHaveLength(1);
    fireEvent.click(screen.getByRole('button', { name: 'Retour à l’accueil' }));
    expect(guest.props.onHome).toHaveBeenCalledOnce();
  });

  it('lets every player look at the grid again, and finds them on that button when they come back', async () => {
    const { props, unmount } = await renderResultats({ onLook: vi.fn() });
    const look = screen.getByRole('button', { name: 'Revoir la grille' });
    expect(look).not.toHaveFocus();
    fireEvent.click(look);
    expect(props.onLook).toHaveBeenCalledOnce();
    unmount();
    await renderResultats({ isHost: true, onLook: vi.fn(), returned: true });
    expect(screen.getByRole('button', { name: 'Revoir la grille' })).toHaveFocus();
  });

  it('is axe-clean (ADR-0050)', async () => {
    const { container } = await renderResultats({ isHost: true, onLook: vi.fn() });
    await expectAxeClean(container);
  });
});
