import { render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { PlayLayout } from '@/ui/play/PlayLayout';

vi.mock('@/ui/play/PlayHeader', () => ({ PlayHeader: () => null }));

const clue = { key: 'a', text: 'Dissonances', across: true, startRow: 0, startCol: 0, cells: [{ row: 0, col: 0 }, { row: 0, col: 1 }] };

function open(matching: ReadonlyArray<string>) {
  vi.stubGlobal('matchMedia', (query: string) => ({ matches: matching.includes(query), addEventListener: () => {}, removeEventListener: () => {} }));
  render(
    <PlayLayout
      title="Grille" progress={0} time="00:00" onBack={() => {}} report={{ surface: 'solo' as never, puzzleId: 'p' }} board={<div />}
      clue={{ clue: clue as never, letters: ['', ''], locked: [false, false], seats: [undefined, undefined], onLetter: () => {} }}
      zoom={{ whole: true, onToggle: () => {} }}
      keys={{ onLetter: () => {}, onBackspace: () => {} }}
    />,
  );
}
const besideClue = () => screen.getByRole('group', { name: 'Définition' }).nextElementSibling === screen.getByRole('button', { name: 'Voir la grille de près' });

afterEach(() => vi.unstubAllGlobals());

describe('the button that changes view', () => {
  it('stands beside the clue in a small window of a computer', () => {
    open(['(pointer: fine)']);
    expect(besideClue()).toBe(true);
  });

  it('stays among the letters under a finger', () => {
    open([]);
    expect(besideClue()).toBe(false);
  });
});
