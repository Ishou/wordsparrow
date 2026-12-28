import { css } from 'styled-system/css';
import { arrowsInCells } from '../Grid/layout';
import { renderCell } from '../Grid/Grid';
import type { GridLayout } from '../Grid/layout';

// Play-screen board: fixed-size keycaps, no frame — bleeds and zooms as a block.
export const DAILY_BOARD: GridLayout = {
  columns: 7,
  cells: [
    // Row 0
    { kind: 'def', clues: ['Saison'], arrow: 'right' },
    { kind: 'letter', letter: 'É' },
    { kind: 'letter', letter: 'T' },
    { kind: 'letter', letter: 'É' },
    { kind: 'empty' },
    { kind: 'def', clues: ['Lac alpin'], arrow: 'down' },
    { kind: 'empty' },
    // Row 1
    { kind: 'def', clues: ['Métal précieux'], arrow: 'right' },
    { kind: 'letter', letter: 'O' },
    { kind: 'letter', letter: 'R' },
    { kind: 'empty' },
    { kind: 'def', clues: ['Rapace'], arrow: 'right' },
    { kind: 'letter', letter: 'A' },
    { kind: 'letter', letter: 'I' },
    // Row 2
    { kind: 'empty' },
    { kind: 'def', clues: ['Conifère'], arrow: 'down' },
    { kind: 'empty' },
    { kind: 'def', clues: ['Fleuve'], arrow: 'right-down' },
    { kind: 'letter', letter: 'S' },
    { kind: 'letter', letter: 'E' },
    { kind: 'empty' },
    // Row 3 — active word PARIS
    { kind: 'def', clues: ['Capitale de la France'], arrow: 'right', active: true },
    { kind: 'letter', letter: 'P', cursor: true },
    { kind: 'letter', letter: 'A', active: true },
    { kind: 'letter', letter: 'R', active: true },
    { kind: 'letter', letter: 'I', active: true },
    { kind: 'letter', letter: 'S', active: true },
    { kind: 'def', clues: ['Note'], arrow: 'down' },
    // Row 4
    { kind: 'def', clues: ['Arbre fruitier'], arrow: 'down' },
    { kind: 'letter', letter: 'I' },
    { kind: 'empty' },
    { kind: 'letter', letter: 'É' },
    { kind: 'empty' },
    { kind: 'letter', letter: 'O' },
    { kind: 'empty' },
    // Row 5
    { kind: 'letter', letter: 'P' },
    { kind: 'letter', letter: 'N' },
    { kind: 'empty' },
    { kind: 'def', clues: ['Sud', 'Oui'] },
    { kind: 'letter', letter: 'N' },
    { kind: 'empty' },
    { kind: 'letter', letter: 'E' },
    // Row 6
    { kind: 'letter', letter: 'I' },
    { kind: 'empty' },
    { kind: 'letter', letter: 'R' },
    { kind: 'letter', letter: 'I' },
    { kind: 'letter', letter: 'E' },
    { kind: 'def', clues: ["Ville d'art"], arrow: 'right' },
    { kind: 'letter', letter: 'R' },
    // Row 7
    { kind: 'def', clues: ['Mois'], arrow: 'right' },
    { kind: 'letter', letter: 'M' },
    { kind: 'letter', letter: 'A' },
    { kind: 'letter', letter: 'I' },
    { kind: 'empty' },
    { kind: 'letter', letter: 'T' },
    { kind: 'empty' },
  ],
};

const board = css({ display: 'grid', gap: '5px', fontFamily: 'wsUi', width: 'max-content' });

export interface PlayGridProps {
  readonly ariaLabel: string;
  readonly layout?: GridLayout;
  readonly cellSize?: number;
}

export function PlayGrid({ ariaLabel, layout = DAILY_BOARD, cellSize = 60 }: PlayGridProps) {
  const arrows = arrowsInCells(layout);
  return (
    <div
      lang="fr"
      role="img"
      aria-label={ariaLabel}
      className={board}
      style={{
        gridTemplateColumns: `repeat(${layout.columns}, ${cellSize}px)`,
        gridAutoRows: `${cellSize}px`,
      }}
    >
      {layout.cells.map((spec, i) => renderCell(spec, i, arrows.get(i)))}
    </div>
  );
}
