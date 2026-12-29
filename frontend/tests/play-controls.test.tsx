import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { createMemoryHistory, createRootRoute, createRouter, RouterProvider } from '@tanstack/react-router';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { OrderedClue } from '@/ui/components/grid/orderClues';
import { t } from '@/ui/i18n';
import { AssistButton } from '@/ui/play/AssistButton';
import { ClueCard } from '@/ui/play/ClueCard';
import { Keyboard } from '@/ui/play/Keyboard';
import { clueCard } from '@/ui/play/clueCardModel';
import { ZoomToggle } from '@/ui/play/ZoomToggle';
import { TIPS } from '@/ui/texts/tips';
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
    expect(screen.queryByRole('button', { name: 'Vérifier' })).toBeNull();
    expect(screen.getByText('Dans 13 min')).toBeInTheDocument();
    rerender(<AssistButton {...props} cooling={false} cooldown={{ ...cooldown, secondsRemaining: 0 }} />);
    expect(screen.getByRole('button', { name: 'Vérifier' })).toBeInTheDocument();
    expect(screen.queryByText('Dans 13 min')).toBeNull();
    expect(screen.getByRole('status')).toHaveTextContent('De nouveau disponible.');
  });
});

describe('a tip while the check rests', () => {
  const button = { icon: null, label: 'Vérifier', info: 'Vérifie les lettres', disabled: false, onActivate: vi.fn() };
  const wait = { visible: true, intervalSeconds: 1800, secondsRemaining: 724, label: 'Dans 13 min', availableAnnouncement: 'De nouveau disponible.' };
  const show = async (cooling: boolean) => {
    const router = createRouter({ routeTree: createRootRoute({ component: () => <main><AssistButton {...button} cooling={cooling} cooldown={wait} /></main> }), history: createMemoryHistory() });
    render(<RouterProvider router={router} />);
    return screen.findByRole('button', { name: cooling ? /astuce/ : 'Vérifier' });
  };
  const titles = TIPS.map(([title]) => t(title));

  it('opens from the time left, another one each time, and leads to all of them', async () => {
    const trigger = await show(true);
    expect(trigger).toHaveAccessibleName('Dans 13 min, une astuce en attendant');
    const seen = new Set<string>();
    for (let turn = 0; turn < titles.length; turn++) {
      fireEvent.click(trigger);
      const tip = await screen.findByRole('dialog');
      seen.add(within(tip).getByRole('heading').textContent);
      expect(within(tip).getByText('Astuce de mots fléchés')).toBeInTheDocument();
      expect(within(tip).getByRole('link', { name: 'Toutes les astuces' })).toHaveAttribute('href', '/aide');
      fireEvent.click(trigger);
      await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    }
    expect([...seen].sort()).toEqual([...titles].sort());
    fireEvent.click(trigger);
    await expectAxeClean(await screen.findByRole('dialog'));
  });

  it('is not offered while the check can be used', async () => {
    await show(false);
    expect(screen.queryByRole('button', { name: /astuce/ })).toBeNull();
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
