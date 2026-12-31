import { act, fireEvent, render, screen } from '@testing-library/react';
import { useState } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Puzzle } from '@/domain';
import { AnnouncerProvider } from '@/ui/components/a11y/Announcer';
import { PuzzleBoard } from '@/ui/components/grid/PuzzleBoard';
import { posKey } from '@/ui/components/grid/playLayout';
import { useGridNavigation, type GridNavigation } from '@/ui/components/grid/useGridNavigation';

// Two words across, crossed by one down through column 4.
const PUZZLE: Puzzle = {
  id: 't', title: 't', language: 'fr', width: 5, height: 3, hintsAllowed: 0, hintsRemaining: 0,
  cells: [
    { kind: 'definition', position: { row: 0, col: 4 }, clues: [{ text: 'Descente', arrow: 'down' }] },
    ...['Honneurs', 'Négligé'].flatMap((text, i) => [
      { kind: 'definition' as const, position: { row: i + 1, col: 0 }, clues: [{ text, arrow: 'right' as const }] as const },
      ...[1, 2, 3, 4].map((col) => ({ kind: 'letter' as const, position: { row: i + 1, col }, entry: '' })),
    ]),
  ],
};
const cell = (row: number, col: number) => screen.getByRole('textbox', { name: `Ligne ${row + 1}, colonne ${col + 1}` });
const press = (...keys: string[]) => keys.forEach((key) => fireEvent.keyDown(document.activeElement!, { key }));

let heard: string[];
const pause = (ms = 1000) => act(() => { vi.advanceTimersByTime(ms); });

function open({ saidElsewhere = false } = {}) {
  const game: { nav?: GridNavigation; find?: () => void; receiveAgain?: () => void } = {};
  function Game() {
    const [found, setFound] = useState<ReadonlySet<string>>(() => new Set());
    const [puzzle, setPuzzle] = useState(PUZZLE);
    game.find = () => setFound(new Set([1, 2, 3, 4].map((col) => posKey(1, col))));
    game.receiveAgain = () => setPuzzle(structuredClone(PUZZLE));
    const nav = useGridNavigation(puzzle, { isCellValidated: (row, col) => found.has(posKey(row, col)), foundWordsSaidElsewhere: saidElsewhere, skipFilledOnAdvance: () => true });
    game.nav = nav;
    return <><PuzzleBoard puzzle={puzzle} nav={nav} validatedPositions={found} entryAt={new Map()} /><button type="button">Retour</button></>;
  }
  const { container } = render(<AnnouncerProvider><Game /></AnnouncerProvider>);
  const live = container.querySelector('[aria-live="polite"]')!;
  const seen = new MutationObserver(() => { if (live.textContent) heard.push(live.textContent); });
  seen.observe(live, { childList: true, subtree: true, characterData: true });
  act(() => cell(1, 1).focus());
  return {
    find: () => act(() => game.find!()),
    receiveAgain: () => act(() => game.receiveAgain!()),
    wrong: (row = 1) => act(() => game.nav!.wordWrong([1, 2, 3, 4].map((col) => ({ row, col })))),
  };
}
const said = async () => {
  pause();
  await Promise.resolve();
  return heard.splice(0);
};

beforeEach(() => {
  heard = [];
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'Date'] });
});
afterEach(() => vi.useRealTimers());

describe('what the grid says', () => {
  it('gives the clue, the length and the letters already there, once per word', async () => {
    open();
    expect(await said()).toEqual(['Honneurs, horizontal, 4 lettres']);
    press('a', 'ArrowRight');
    await said();
    press('Tab', 'Tab', 'Tab');
    expect(await said()).toEqual(['Honneurs, 4 lettres : A, point, point, point']);
  });

  it('gives the direction only when it changes', async () => {
    open();
    await said();
    press('Tab');
    expect(await said()).toEqual(['Descente, vertical, 2 lettres']);
    press('Tab');
    expect(await said()).toEqual(['Négligé, horizontal, 4 lettres']);
    press('Tab');
    expect(await said()).toEqual(['Honneurs, 4 lettres']);
    press('Tab', 'Tab');
    expect(await said()).toEqual(['Négligé, 4 lettres']);
    press('Tab', 'Tab');
    expect(await said()).toEqual(['Descente, vertical, 2 lettres']);
  });

  it('gives a letter and its place, erased or written', async () => {
    open();
    await said();
    press('é');
    expect(await said()).toEqual(['E, lettre 1 sur 4']);
    press('Backspace');
    expect(await said()).toEqual(['effacé, lettre 1 sur 4']);
  });

  it('gives only the last letter of a run, and says that the word is full', async () => {
    open();
    await said();
    for (const letter of 'ABC') { press(letter); pause(200); }
    press('D');
    expect(await said()).toEqual(['D, lettre 4 sur 4, mot complet']);
  });

  it('says the letter that fills a hole, then the one that replaces it, at the same place', async () => {
    open();
    act(() => cell(1, 3).focus());
    press('C', 'D');
    act(() => cell(1, 1).focus());
    press('A');
    await said();
    press('B');
    expect(await said()).toEqual(['B, lettre 2 sur 4, mot complet']);
    press('X');
    expect(await said()).toEqual(['X, lettre 2 sur 4, mot complet']);
  });

  it('gives only the last word passed over', async () => {
    open();
    press('Tab', 'Tab');
    expect(await said()).toEqual(['Négligé, horizontal, 4 lettres']);
  });

  it('says that a word is found where the game shows it', async () => {
    const { find } = open();
    press('A', 'B', 'C', 'D');
    find();
    expect(await said()).toEqual(['D, lettre 4 sur 4, mot trouvé']);
  });

  it('says that a word is found once the answer comes, after it was said to be full', async () => {
    const { find } = open();
    press('A', 'B', 'C', 'D');
    expect(await said()).toEqual(['D, lettre 4 sur 4, mot complet']);
    find();
    expect(await said()).toEqual(['mot trouvé']);
  });

  it('keeps to the next word when the answer comes after it', async () => {
    const { find } = open();
    press('A', 'B', 'C', 'D');
    await said();
    press('Tab');
    find();
    expect(await said()).toEqual(['Descente, vertical, 2 lettres : D, point']);
  });

  it('leaves a found word to a shared game, which says it', async () => {
    const { find } = open({ saidElsewhere: true });
    press('A', 'B', 'C', 'D');
    find();
    expect(await said()).toEqual([]);
  });

  it('does not say that a word is full once the game says that it is wrong', async () => {
    const { wrong } = open();
    press('A', 'B', 'C', 'D');
    wrong();
    expect(await said()).toEqual([]);
    press('D');
    expect(await said()).toEqual(['D, lettre 4 sur 4, mot complet']);
    wrong();
    expect(await said()).toEqual([]);
  });

  it('keeps a letter of another word, or the next clue, when a word is wrong', async () => {
    const { wrong } = open();
    await said();
    press('A');
    wrong(2);
    expect(await said()).toEqual(['A, lettre 1 sur 4']);
    press('Tab');
    wrong();
    expect(await said()).toEqual(['Descente, vertical, 2 lettres']);
  });

  it('does not say the clue again when the same grid is received again', async () => {
    const { receiveAgain } = open();
    await said();
    receiveAgain();
    expect(await said()).toEqual([]);
  });

  it('says the word in hand again on the way back to the grid', async () => {
    open();
    await said();
    act(() => screen.getByRole('button', { name: 'Retour' }).focus());
    expect(await said()).toEqual([]);
    act(() => cell(1, 1).focus());
    expect(await said()).toEqual(['Honneurs, 4 lettres']);
    act(() => cell(1, 2).focus());
    expect(await said()).toEqual([]);
  });

  it('is quiet once a dialog is open', async () => {
    open();
    press('A', 'B', 'C', 'D');
    const dialog = document.body.appendChild(document.createElement('div'));
    dialog.setAttribute('role', 'dialog');
    dialog.tabIndex = -1;
    dialog.focus();
    expect(await said()).toEqual([]);
    dialog.remove();
  });
});
