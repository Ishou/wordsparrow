import { fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { Puzzle } from '@/domain';
import { orderClues, type OrderedClue } from '@/ui/components/grid/orderClues';
import { AssistButton } from '@/ui/play/AssistButton';
import { ClueCard } from '@/ui/play/ClueCard';
import { Keyboard } from '@/ui/play/Keyboard';
import { clueCard } from '@/ui/play/clueCardModel';
import { ZoomToggle } from '@/ui/play/ZoomToggle';
import { expectAxeClean } from '@/test/a11y';
import { forgetAnimations, recordAnimations } from './fixtures/animations';

const clue: OrderedClue = { key: '0:0:down', startRow: 1, startCol: 0, across: false, text: 'Oiseau des villes', cells: [{ row: 1, col: 0 }, { row: 2, col: 0 }] };
const nav = (cursor: { row: number; col: number } | null) => ({ getEntryAt: (row: number) => (row === 1 ? 'P' : ''), localCursor: cursor && { position: cursor, direction: 'down' as const }, isCellValidated: (row: number) => row === 1, goTo: vi.fn() });

const onComputer = () => vi.stubGlobal('matchMedia', (media: string) => ({ media, matches: media.includes('pointer: fine'), addEventListener: vi.fn(), removeEventListener: vi.fn() }));
const DEVICES = [['phone', () => {}], ['computer', onComputer]] as const;
const letterTiles = () => within(screen.getByRole('group', { name: 'Définition' })).getAllByRole('button', { hidden: true }).filter((button) => button.tabIndex < 0);
afterEach(() => vi.unstubAllGlobals());

describe('clueCard', () => {
  it('reads the word as it is written and finds the cursor in it', () => {
    const card = clueCard(clue, nav({ row: 2, col: 0 }), vi.fn(), vi.fn());
    expect(card.letters).toEqual(['P', '']);
    expect(card.current).toBe(1);
    expect(clueCard(clue, nav({ row: 5, col: 5 }), vi.fn(), vi.fn()).current).toBeUndefined();
    expect(clueCard(clue, nav(null), vi.fn(), vi.fn()).current).toBeUndefined();
  });
});

describe('ClueCard', () => {
  it.each(DEVICES)('shows the clue, its direction and length, and leads to the next on a %s', async (_, setUp) => {
    setUp();
    const onNext = vi.fn();
    const { container } = render(<ClueCard {...clueCard(clue, nav({ row: 1, col: 0 }), vi.fn(), onNext)} />);
    expect(screen.getByRole('group', { name: 'Définition' })).toHaveTextContent('Oiseau des villes');
    expect(screen.getByText('vertical, 2 lettres')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Définition suivante' }));
    expect(onNext).toHaveBeenCalledOnce();
    await expectAxeClean(container);
  });

  it.each(DEVICES)('says that the next clue is one to fill when it goes on from a full word, on a %s', async (_, setUp) => {
    setUp();
    const { container } = render(<ClueCard {...clueCard(clue, nav(null), vi.fn(), vi.fn())} goesOn />);
    expect(screen.getByRole('button', { name: 'Définition suivante à remplir' })).toBeEnabled();
    await expectAxeClean(container);
  });

  it.each(DEVICES)('leads to the cell of a letter, along the word, unless that letter is confirmed, on a %s', (_, setUp) => {
    setUp();
    const grid = nav({ row: 1, col: 0 });
    render(<ClueCard {...clueCard(clue, grid, vi.fn(), vi.fn())} />);
    const [confirmed, free] = letterTiles();
    expect([confirmed, free].map((tile) => tile.textContent)).toEqual(['P', '']);
    fireEvent.click(confirmed);
    expect(grid.goTo).not.toHaveBeenCalled();
    fireEvent.click(free);
    expect(grid.goTo).toHaveBeenCalledExactlyOnceWith({ row: 2, col: 0 }, 'down');
  });

  it.each(DEVICES)('gives a confirmed letter the colour of the player who found it, and no other, on a %s', (_, setUp) => {
    setUp();
    const seats = new Map([['1,0', 2], ['2,0', 3]]);
    render(<ClueCard {...clueCard(clue, nav(null), vi.fn(), vi.fn(), seats)} />);
    const [confirmed, free] = letterTiles();
    expect(confirmed.style.getPropertyValue('--player-color')).toBe('var(--colors-ws-seat2)');
    expect(free.style.getPropertyValue('--player-color')).toBe('');
  });
});

describe('the hyphens of a compound word', () => {
  const across = (separators?: number[]) => orderClues({
    width: 5, height: 1,
    cells: [
      { kind: 'definition', position: { row: 0, col: 0 }, clues: [{ text: 'Petit coup', arrow: 'right', separators }] },
      ...[1, 2, 3, 4].map((col) => ({ kind: 'letter', position: { row: 0, col } })),
    ],
  } as unknown as Puzzle)[0]!;

  it.each(DEVICES)('stand before the letters they come before in the grid, on a %s', (_, setUp) => {
    setUp();
    const { rerender } = render(<ClueCard {...clueCard(across([2]), nav(null), vi.fn(), vi.fn())} />);
    expect(letterTiles().map((tile) => within(tile).queryAllByTestId('panel-hyphen').length)).toEqual([0, 0, 1, 0]);
    rerender(<ClueCard {...clueCard(across(), nav(null), vi.fn(), vi.fn())} />);
    expect(screen.queryByTestId('panel-hyphen')).toBeNull();
  });
});

describe('AssistButton', () => {
  const props = { icon: null, label: 'Vérifier', info: 'Vérifie les lettres', disabled: false, onActivate: vi.fn() };
  const cooldown = { visible: true, intervalSeconds: 1800, label: 'Dans 13 min', availableAnnouncement: 'De nouveau disponible.' };

  it('opens its icon once when the button comes back, and not when it was there from the start', () => {
    const played = recordAnimations();
    try {
      const at = (cooling: boolean) => <AssistButton {...props} cooling={cooling} cooldown={{ ...cooldown, secondsRemaining: cooling ? 1 : 0 }} />;
      const openings = () => played.filter(({ element }) => element.closest('button')).length;
      const { rerender } = render(at(false));
      expect(openings()).toBe(0);
      rerender(at(true));
      expect(openings()).toBe(0);
      rerender(at(false));
      rerender(at(false));
      expect(openings()).toBe(1);
    } finally {
      forgetAnimations();
    }
  });

  it('puts the time left in place of the button, then gives the button back', () => {
    const { rerender } = render(<AssistButton {...props} cooling cooldown={{ ...cooldown, secondsRemaining: 724 }} />);
    expect(screen.queryByRole('button')).toBeNull();
    expect(screen.getByText('Dans 13 min')).toBeInTheDocument();
    rerender(<AssistButton {...props} cooling={false} cooldown={{ ...cooldown, secondsRemaining: 0 }} />);
    expect(screen.getByRole('button', { name: 'Vérifier' })).toBeInTheDocument();
    expect(screen.queryByText('Dans 13 min')).toBeNull();
    expect(screen.getByRole('status')).toHaveTextContent('De nouveau disponible.');
  });
});

describe('ZoomToggle', () => {
  it('says where it leads', () => {
    const { rerender } = render(<ZoomToggle whole onToggle={vi.fn()} />);
    expect(screen.getByRole('button', { name: 'Voir la grille de près' })).toBeInTheDocument();
    rerender(<ZoomToggle whole={false} onToggle={vi.fn()} />);
    expect(screen.getByRole('button', { name: 'Voir toute la grille' })).toBeInTheDocument();
  });
});

describe('Keyboard', () => {
  it('changes the view from a key among the letters, only where there is a grid to look at', () => {
    const onToggle = vi.fn();
    const keys = { onLetter: vi.fn(), onBackspace: vi.fn() };
    const { rerender } = render(<Keyboard {...keys} zoom={{ whole: true, onToggle }} />);
    fireEvent.pointerDown(screen.getByRole('button', { name: 'Voir la grille de près' }));
    expect(onToggle).toHaveBeenCalledOnce();
    expect(keys.onLetter).not.toHaveBeenCalled();
    rerender(<Keyboard {...keys} />);
    expect(screen.queryByRole('button', { name: /^Voir/ })).toBeNull();
  });
});
