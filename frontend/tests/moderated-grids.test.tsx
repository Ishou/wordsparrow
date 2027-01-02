import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { RouterProvider, createMemoryHistory, createRootRoute, createRouter } from '@tanstack/react-router';
import { http, HttpResponse } from 'msw';
import { setupServer } from 'msw/node';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import type { GridModeration } from '@/application';
import type { SurveyClient } from '@/application/survey';
import { createHttpGridModeration } from '@/infrastructure';
import { moderationHandlers, REMOVED_EXAMPLE, REPORTED_EXAMPLE } from '@/infrastructure/mocks/handlers/moderation';
import { expectAxeClean } from '@/test/a11y';
import { Toast, ToastProvider } from '@/ui/components/primitives';
import { HandledScreen } from '@/ui/moderation/HandledScreen';
import { ReportsScreen } from '@/ui/moderation/ReportsScreen';

const BASE = 'http://grid.test';
const GRID = `${BASE}/v1/moderation/puzzles/:id`;
let gridModeration: GridModeration;
const server = setupServer();
beforeAll(() => {
  server.listen({ onUnhandledRequest: 'error' });
  gridModeration = createHttpGridModeration({ baseUrl: BASE });
});
beforeEach(() => server.resetHandlers(...moderationHandlers()));
afterAll(() => server.close());

const clue = { reportId: 'r1', wordText: 'CHAT', clueText: 'Animal qui miaule', reason: 'erreur_sens', surface: 'daily', puzzleId: 'p1', count: 1, latestNote: null, latestAt: '2026-07-11T10:00:00Z', mine: false };
function open(Screen: typeof ReportsScreen, clues: unknown[] = []) {
  const surveyClient = { listSignalements: vi.fn().mockResolvedValue(clues), listHandledSignalements: vi.fn().mockResolvedValue([]) } as unknown as SurveyClient;
  const root = createRootRoute({ component: () => <ToastProvider><Screen surveyClient={surveyClient} gridModeration={gridModeration} /><Toast /></ToastProvider> });
  return render(<RouterProvider router={createRouter({ routeTree: root, history: createMemoryHistory() })} />);
}
const press = async (name: string) => fireEvent.click(await screen.findByRole('button', { name }));
const sheet = async (name: string) => within(await screen.findByRole('dialog', { name }));

describe('the reported grids of players', () => {
  it('shows the name, the author and the reasons, above the clues, and reads well with axe', async () => {
    const { container } = open(ReportsScreen, [clue]);
    expect(await screen.findByRole('heading', { name: 'Les perles du bureau' })).toBeInTheDocument();
    for (const text of ['Vise une personne (2), Insulte ou moquerie', '3 fois', /^De Dominique, /]) expect(screen.getByText(text)).toBeInTheDocument();
    expect(await screen.findAllByRole('heading', { level: 2 })).toMatchObject([{ textContent: 'Grilles composées' }, { textContent: 'Définitions' }]);
    await expectAxeClean(container);
  });

  it('reads the words, removes the grid, and puts it back from its card', async () => {
    open(ReportsScreen);
    await press('Lire Les perles du bureau');
    const reading = await sheet('Les perles du bureau');
    expect(await reading.findByText('Sa spécialité')).toBeInTheDocument();
    expect(reading.getByText('Une fois retirée, son lien ne s’ouvre plus. Tu as 30 jours pour la remettre.')).toBeInTheDocument();
    await press('Retirer');
    await waitFor(() => expect(screen.getByText('Retirée').closest('[data-settled]')).toHaveFocus());
    expect(await gridModeration.removed()).toHaveLength(2);

    await press('Remettre');
    expect(await screen.findByText('Remise')).toBeInTheDocument();
    expect(await gridModeration.removed()).toHaveLength(1);
  });

  it('files the reports and leaves the grid', async () => {
    open(ReportsScreen);
    await press('Lire Les perles du bureau');
    await press('Classer');
    expect(await screen.findByText('Classée')).toBeInTheDocument();
    expect(await gridModeration.reported()).toEqual([]);
    expect(await gridModeration.removed()).toHaveLength(1);
  });

  it('keeps the sheet open when removing fails, and says when the grid is gone', async () => {
    server.use(http.delete(GRID, () => new HttpResponse(null, { status: 500 }), { once: true }), http.delete(GRID, () => new HttpResponse(null, { status: 404 })));
    open(ReportsScreen);
    await press('Lire Les perles du bureau');
    await press('Retirer');
    expect(await screen.findByRole('alert')).toHaveTextContent('Impossible pour le moment. Réessaie.');
    await press('Retirer');
    await waitFor(() => expect(screen.getByRole('alert')).toHaveTextContent('Cette grille n’existe plus.'));
  });

  it('still shows the clues when the grids cannot be read', async () => {
    server.use(http.get(`${BASE}/v1/moderation/puzzles`, () => new HttpResponse(null, { status: 500 })));
    open(ReportsScreen, [clue]);
    expect(await screen.findByRole('alert')).toHaveTextContent('Impossible à charger.');
    expect(await screen.findByRole('heading', { name: 'CHAT' })).toBeVisible();
  });
});

describe('the removed grids, in the history', () => {
  it('names a grid without a name by its author, says until when it is kept, and puts it back', async () => {
    open(HandledScreen);
    expect(await screen.findByText(/^Sera effacée le \d/)).toBeInTheDocument();
    await press('Lire Grille de Camille');
    expect(await (await sheet('Grille de Camille')).findByText('Corne au front')).toBeInTheDocument();
    await press('Remettre la grille');
    expect(await screen.findByText('Remise')).toBeInTheDocument();
    expect(await gridModeration.removed()).toEqual([]);
  });

  it('asks before erasing for good', async () => {
    open(HandledScreen);
    await press('Lire Grille de Camille');
    const erase = await screen.findByRole('button', { name: 'Effacer tout de suite' });
    erase.focus();
    fireEvent.click(erase);
    const question = await screen.findByRole('dialog', { name: 'Effacer cette grille ?' });
    expect(question).toHaveTextContent('pour toujours');
    expect(question).toHaveFocus();
    expect(await gridModeration.read(REMOVED_EXAMPLE)).toBeDefined();
    await press('Effacer');
    expect(await screen.findByText('Effacée')).toBeInTheDocument();
    await expect(gridModeration.read(REMOVED_EXAMPLE)).rejects.toMatchObject({ kind: 'gone' });
  });
});

describe('a grid read by its link', () => {
  const type = (value: string) => fireEvent.change(screen.getByRole('textbox', { name: 'Lien de la grille' }), { target: { value } });

  it('finds the grid in what was pasted, removes it, says so and gives the focus back', async () => {
    await gridModeration.dismiss(REPORTED_EXAMPLE);
    open(ReportsScreen);
    await press('Lire une grille par son lien');
    await sheet('Lire une grille');
    expect(screen.getByRole('button', { name: 'Lire' })).toBeDisabled();
    type(`Regarde https://wordsparrow.io/play?grille=${REPORTED_EXAMPLE.toUpperCase()} !`);
    fireEvent.keyDown(screen.getByRole('textbox'), { key: 'Enter' });

    const reading = await sheet('Les perles du bureau');
    expect(await reading.findByText('Sa spécialité')).toBeInTheDocument();
    expect(reading.queryByRole('button', { name: 'Classer' })).toBeNull();
    await press('Retirer');
    expect(await screen.findByText('Les perles du bureau : retirée')).toBeInTheDocument();
    await waitFor(() => expect(screen.getByRole('button', { name: 'Lire une grille par son lien' })).toHaveFocus());
    expect(await gridModeration.removed()).toHaveLength(2);
  });

  it('says when no grid is at this link, until the link changes', async () => {
    open(ReportsScreen);
    await press('Lire une grille par son lien');
    await sheet('Lire une grille');
    type('0190e3a4-7a2c-7c9e-8f13-0000000000ff');
    await press('Lire');
    expect(await screen.findByRole('alert')).toHaveTextContent('Aucune grille à ce lien.');
    type('0190e3a4-7a2c-7c9e-8f13-0000000000f');
    expect(screen.queryByRole('alert')).toBeNull();
  });
});
