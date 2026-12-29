import { describe, expect, it } from 'vitest';
import { apiPuzzleToDomain } from '@/infrastructure/api/grid/mapper';
import type { components } from '@/infrastructure/api/grid/types';
import type { DefinitionCell, Puzzle } from '@/domain';

type ApiPuzzle = components['schemas']['Puzzle'];
const baseHeader: Omit<ApiPuzzle, 'width' | 'height' | 'cells'> = {
  id: '0190e3a4-7a2c-7c9e-8f1a-9b2d3e4f5a6b',
  title: 't', language: 'fr',
  hintsAllowed: 3,
  hintsRemaining: 3,
  secondsUntilNextHint: null,
  secondsUntilNextVerify: null,
  createdAt: '2026-04-24T15:30:00Z',
  clues: [],
};

describe('apiPuzzleToDomain', () => {
  it('propagates hintsAllowed from the wire onto the domain Puzzle', () => {
    const api: ApiPuzzle = {
      ...baseHeader, hintsAllowed: 3, width: 1, height: 1, cells: [],
    };
    expect(apiPuzzleToDomain(api).hintsAllowed).toBe(3);
  });

  it('propagates secondsUntilNextHint from the wire onto the domain Puzzle', () => {
    const api: ApiPuzzle = {
      ...baseHeader, secondsUntilNextHint: 420, width: 1, height: 1, cells: [],
    };
    expect(apiPuzzleToDomain(api).secondsUntilNextHint).toBe(420);
  });

  it('renames column→col, lifts letters/blocks/single-clue defs, omits `answer` when blank', () => {
    const api: ApiPuzzle = {
      ...baseHeader, width: 4, height: 1,
      cells: [
        { kind: 'block', position: { row: 0, column: 0 } },
        {
          kind: 'definition', position: { row: 0, column: 1 },
          clueId: 'c1', text: 'Capitale', arrow: 'right', separators: [],
        },
        { kind: 'letter', position: { row: 0, column: 2 } },
        { kind: 'letter', position: { row: 0, column: 3 } },
      ],
    };

    expect(apiPuzzleToDomain(api).cells).toEqual([
      { kind: 'block', position: { row: 0, col: 0 } },
      {
        kind: 'definition', position: { row: 0, col: 1 },
        clues: [{ text: 'Capitale', arrow: 'right', separators: [] }],
      },
      { kind: 'letter', position: { row: 0, col: 2 }, entry: '' },
      { kind: 'letter', position: { row: 0, col: 3 }, entry: '' },
    ]);
  });

  it('merges two definition cells at the same position into a [right, down] stack', () => {
    // Wire emits `down` first; ADR-0005 §3a still requires `right`
    // first in the domain stack regardless of wire order.
    const api: ApiPuzzle = {
      ...baseHeader, width: 2, height: 2,
      cells: [
        { kind: 'definition', position: { row: 0, column: 0 }, clueId: 'c2', text: 'Saison', arrow: 'down', separators: [] },
        { kind: 'letter', position: { row: 0, column: 1 } },
        { kind: 'definition', position: { row: 0, column: 0 }, clueId: 'c1', text: 'Astre', arrow: 'right', separators: [] },
        { kind: 'letter', position: { row: 1, column: 0 } },
      ],
    };

    const domain = apiPuzzleToDomain(api);
    expect(domain.cells).toHaveLength(3);
    const def = domain.cells[0];
    expect(def.kind).toBe('definition');
    if (def.kind !== 'definition') return;
    expect(def.clues).toEqual([
      { text: 'Astre', arrow: 'right', separators: [] },
      { text: 'Saison', arrow: 'down', separators: [] },
    ]);
  });

  it('keeps both clues for same-axis dual cells in API order (down-right + right)', () => {
    // left-col inner skeleton cells produce DOWN_RIGHT + RIGHT (both horizontal);
    // ADR-0005 §3a amendment 2: same-axis duals preserve API order, not horizontal-first.
    const api: ApiPuzzle = {
      ...baseHeader, width: 3, height: 1,
      cells: [
        { kind: 'definition', position: { row: 0, column: 0 }, clueId: 'c1', text: 'Animaux', arrow: 'down-right', separators: [] },
        { kind: 'definition', position: { row: 0, column: 0 }, clueId: 'c2', text: 'Couleur', arrow: 'right', separators: [] },
        { kind: 'letter', position: { row: 0, column: 1 } },
        { kind: 'letter', position: { row: 0, column: 2 } },
      ],
    };

    const domain = apiPuzzleToDomain(api);
    expect(domain.cells).toHaveLength(3);
    const def = domain.cells[0];
    expect(def.kind).toBe('definition');
    if (def.kind !== 'definition') return;
    expect(def.clues).toEqual([
      { text: 'Animaux', arrow: 'down-right', separators: [] },
      { text: 'Couleur', arrow: 'right', separators: [] },
    ]);
  });

  it('keeps both clues for same-axis dual cells in API order (right-down + down)', () => {
    // top-row inner skeleton cells produce RIGHT_DOWN + DOWN (both vertical);
    // ADR-0005 §3a amendment 2: same-axis duals preserve API order.
    const api: ApiPuzzle = {
      ...baseHeader, width: 1, height: 3,
      cells: [
        { kind: 'definition', position: { row: 0, column: 0 }, clueId: 'c1', text: 'Planète', arrow: 'right-down', separators: [] },
        { kind: 'definition', position: { row: 0, column: 0 }, clueId: 'c2', text: 'Fleuve', arrow: 'down', separators: [] },
        { kind: 'letter', position: { row: 1, column: 0 } },
        { kind: 'letter', position: { row: 2, column: 0 } },
      ],
    };

    const domain = apiPuzzleToDomain(api);
    expect(domain.cells).toHaveLength(3);
    const def = domain.cells[0];
    expect(def.kind).toBe('definition');
    if (def.kind !== 'definition') return;
    expect(def.clues).toEqual([
      { text: 'Planète', arrow: 'right-down', separators: [] },
      { text: 'Fleuve', arrow: 'down', separators: [] },
    ]);
  });

  it('marks the clues of the author, and nothing where they are not known', () => {
    const api = (authorClueIds?: string[]): ApiPuzzle => ({
      ...baseHeader, width: 2, height: 1, authored: { authorName: 'Camille', authorClueIds },
      cells: [
        { kind: 'definition', position: { row: 0, column: 0 }, clueId: 'down', text: 'Sud', arrow: 'down', separators: [] },
        { kind: 'definition', position: { row: 0, column: 0 }, clueId: 'right', text: 'Chien de Léa', arrow: 'right', separators: [] },
        { kind: 'letter', position: { row: 0, column: 1 } },
      ],
    });
    const marked = (puzzle: Puzzle) => (puzzle.cells[0] as DefinitionCell).clues.map(({ text, byAuthor }) => [text, byAuthor]);
    const known = apiPuzzleToDomain(api(['right']));
    expect(marked(known)).toEqual([['Chien de Léa', true], ['Sud', undefined]]);
    expect(known.authored).toEqual({ authorName: 'Camille' });
    expect(marked(apiPuzzleToDomain(api()))).toEqual([['Chien de Léa', undefined], ['Sud', undefined]]);
  });

  it('carries DefinitionCell.separators onto the domain clue', () => {
    // ARC-EN-CIEL-style compound: hyphens precede the answer's 4th and 6th letters.
    const oneAcrossCompoundPuzzle = (): ApiPuzzle => ({
      ...baseHeader, width: 4, height: 1,
      cells: [
        {
          kind: 'definition', position: { row: 0, column: 0 },
          clueId: 'c1', text: 'Composé', arrow: 'right', separators: [3, 5],
        },
        { kind: 'letter', position: { row: 0, column: 1 } },
        { kind: 'letter', position: { row: 0, column: 2 } },
        { kind: 'letter', position: { row: 0, column: 3 } },
      ],
    });
    const api = oneAcrossCompoundPuzzle();
    const puzzle = apiPuzzleToDomain(api);
    const def = puzzle.cells.find((c) => c?.kind === 'definition') as DefinitionCell;
    expect(def.clues[0].separators).toEqual([3, 5]);
  });
});
