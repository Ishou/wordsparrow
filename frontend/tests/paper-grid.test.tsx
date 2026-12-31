import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { readPaperNumber, solverFrom, type PuzzleRepository } from '@/application';
import type { Puzzle } from '@/domain';
import type { SurveyClient } from '@/application/survey';
import { createStaticPaperGrids } from '@/infrastructure';
import type { PlayScreenProps } from '@/ui/play/PlayScreen';
import { choose, focusCell, letters, openPast, press, puzzle, show, solution } from './fixtures/pastDaily';

const sheet: Puzzle = { ...puzzle, paper: { number: 12 } };
const today = new Date().toISOString().slice(0, 10);
const puzzleRepository = { listDailySummaries: async () => ({ items: [{ id: 'grid-today', date: today, gridNumber: 1, difficulty: null, totalLetterCells: 3 }], hasMore: false }) } as unknown as PuzzleRepository;
const validate = vi.fn(solverFrom(solution).validate);
const openSheet = (props: Partial<PlayScreenProps> = {}) => openPast({ puzzle: sheet, date: undefined, paper: { solution, dailyId: 'daily-1' }, puzzleSolver: { ...solverFrom(solution), validate }, puzzleRepository, ...props });

describe('the files of the paper grids (ADR-0136)', () => {
  const answering = (body: string, init: ResponseInit) => vi.fn(async () => new Response(body, init)) as unknown as typeof fetch;
  const json = { headers: { 'content-type': 'application/json' } };

  it('gives the grid its number, its letters and an id that is not the daily’s', async () => {
    const file = { number: 12, dailyId: 'daily-1', puzzle: { id: 'own-id', title: 't', language: 'fr', width: 2, height: 1, hintsAllowed: 0, hintsRemaining: 0, cells: [{ kind: 'letter', position: { row: 0, column: 0 } }] }, letters: [{ row: 0, column: 0, letter: 'A' }] };
    const fetch = answering(JSON.stringify(file), json);
    const grid = await createStaticPaperGrids(fetch).open(12);
    expect(fetch).toHaveBeenCalledWith('/grilles-papier/12.json');
    expect(grid).toMatchObject({ dailyId: 'daily-1', puzzle: { id: 'own-id', paper: { number: 12 } }, solution: { puzzleId: 'own-id', cells: file.letters } });
  });

  it('knows a number that no sheet has from a failure', async () => {
    expect(await createStaticPaperGrids(answering('{}', { ...json, status: 404 })).open(99)).toBeNull();
    expect(await createStaticPaperGrids(answering('<html>', { headers: { 'content-type': 'text/html' } })).open(99)).toBeNull();
    await expect(createStaticPaperGrids(answering('', { status: 503 })).open(12)).rejects.toThrow('503');
  });

  it.each(['0', '012', '10000', '-1', '1e3', '../1', '', '12 '])('takes « %s » for no number', (text) => {
    expect(readPaperNumber(text)).toBeNull();
  });
});

describe('PlayScreen of a paper grid', () => {
  it('has its number for a name, never a day', async () => {
    await openSheet();
    expect(screen.getByRole('heading', { level: 1, name: 'Grille papier n° 12' })).toBeInTheDocument();
  });

  it('checks and reveals without account nor server, and asks for no day', async () => {
    const { fetchSolution, trackEvent } = await openSheet();
    press(/^Vérifier/);
    expect(await screen.findByText(/1 juste.*1 à revoir/)).toBeInTheDocument();
    focusCell(1);
    await choose('Une lettre');
    await waitFor(() => expect(letters()[1]![1]).toBe('R'));
    expect(fetchSolution).not.toHaveBeenCalled();
    expect(trackEvent.mock.calls.every(([, , name]) => !String(name).includes('mode=solo'))).toBe(true);
  });

  it('reports a clue against the daily it was copied from, not the copy', async () => {
    const submitSignalement = vi.fn(async () => {});
    await openSheet({ surveyClient: { submitSignalement } as unknown as SurveyClient });
    focusCell(1);
    const options = screen.getByRole('button', { name: 'Options de la grille' });
    fireEvent.pointerDown(options);
    fireEvent.click(options);
    press(/^Signaler/, within(await screen.findByRole('dialog', { name: 'Options de la grille' })));
    const report = within(await screen.findByRole('dialog', { name: 'Signaler cette définition' }));
    fireEvent.click(report.getAllByRole('radio')[0]!);
    press('Envoyer', report);
    await waitFor(() => expect(submitSignalement).toHaveBeenCalledWith(expect.objectContaining({ clueText: 'Précieux', puzzleId: 'daily-1' })));
  });

  it('leads to today’s grid once the solution was seen', async () => {
    await openSheet();
    await show();
    expect(await screen.findByRole('link', { name: 'Jouer la grille du jour' })).toHaveAttribute('href', '/play');
  });

  it('is won in the browser, under its own name, and leads to today’s grid', async () => {
    const { trackEvent } = await openSheet();
    for (const [at, key] of [[1, 'R'], [2, 'S']] as const) {
      focusCell(at);
      fireEvent.keyDown(screen.getAllByRole('textbox')[at]!, { key });
    }
    const win = await screen.findByRole('dialog', undefined, { timeout: 5000 });
    expect(validate).toHaveBeenCalled();
    expect(win).toHaveTextContent('Grille papier n° 12');
    expect(win).not.toHaveTextContent('Partager');
    expect(await screen.findByRole('link', { name: 'Jouer la grille du jour' })).toBeInTheDocument();
    await waitFor(() => expect(trackEvent).toHaveBeenCalledWith('frontend', 'grid_finished:v1', 'gridSize=4x1;mode=paper', expect.any(Number)));
  });
});
