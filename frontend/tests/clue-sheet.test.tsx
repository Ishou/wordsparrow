import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { http, HttpResponse } from 'msw';
import { setupServer } from 'msw/node';
import { createGridCorrectionClient } from '@/infrastructure';
import { expectAxeClean } from '@/test/a11y';
import { ClueSheet } from '@/ui/moderation/ClueSheet';

const GRID = 'http://grid.test';
const ID = '0190e3a4-7a2c-7c9e-8f1a-0000000000aa';
const CLUE = 'Animal qui miaule';
const correctionClient = createGridCorrectionClient({ baseUrl: GRID });

let sent: unknown[] = [];
const accept = async ({ request }: { request: Request }) => { sent.push(await request.json()); return HttpResponse.json({ correctionId: ID, backfillStatus: 'pending' }, { status: 202 }); };
const server = setupServer(
  http.get(`${GRID}/v1/corrections/preview`, () => HttpResponse.json({ affectedDailies: 1, affectedSolo: 3 })),
  http.get(`${GRID}/v1/corrections/blocklist-preview`, () => HttpResponse.json({ affectedDailies: 1, affectedSolo: 1 })),
  http.get(`${GRID}/v1/words/CHAT/clues`, () => HttpResponse.json({ clues: [{ text: CLUE, theme: null }, { text: 'Matou', theme: null }] })),
  http.post(`${GRID}/v1/corrections`, accept),
  http.post(`${GRID}/v1/corrections/blocklist-word`, accept),
);
beforeAll(() => server.listen({ onUnhandledRequest: 'error' }));
afterEach(() => { server.resetHandlers(); sent = []; });
afterAll(() => server.close());

const onDone = vi.fn();
const onClose = vi.fn();
afterEach(() => { onDone.mockReset(); onClose.mockReset(); });

async function openSheet(word?: string) {
  render(<ClueSheet open clue={CLUE} owner={word ? { wordText: word } : { puzzleId: 'p1' }} correctionClient={correctionClient} onDone={onDone} onClose={onClose} finalFocusEl={() => null} />);
  const sheet = within(await screen.findByRole('dialog'));
  await sheet.findByText('Dans 4 grilles');
  return sheet;
}
const press = (name: string) => fireEvent.click(screen.getByRole('button', { name }));
const field = () => screen.getByRole<HTMLTextAreaElement>('textbox', { name: 'Définition' });

describe('the sheet of a clue', () => {
  it('opens on the clue as it is, and Enter saves it once changed', async () => {
    await openSheet('CHAT');
    expect(field().value).toBe(CLUE);
    fireEvent.keyDown(field(), { key: 'Enter' });
    expect(screen.getByRole('button', { name: 'Enregistrer' })).toBeDisabled();

    fireEvent.change(field(), { target: { value: ' Il miaule ' } });
    fireEvent.keyDown(field(), { key: 'Enter', isComposing: true });
    expect(sent).toEqual([]);
    fireEvent.keyDown(field(), { key: 'Enter' });

    await waitFor(() => expect(onDone).toHaveBeenCalledWith('corrected', ID, 'Il miaule'));
    expect(sent).toEqual([{ kind: 'replace', oldClueText: CLUE, newClueText: 'Il miaule', wordText: 'CHAT' }]);
    expect(onClose).toHaveBeenCalledOnce();
  });

  it('fills the field with another clue of the word', async () => {
    const sheet = await openSheet('CHAT');
    press('Autres définitions du mot');
    fireEvent.click(await sheet.findByRole('button', { name: 'Matou' }));
    expect(sheet.queryByRole('button', { name: CLUE })).toBeNull();
    expect(field().value).toBe('Matou');
    expect(screen.getByRole('button', { name: 'Enregistrer' })).toBeEnabled();
  });

  it('without the word, names none and asks nothing that would give it away', async () => {
    const asked: string[] = [];
    server.events.on('request:start', ({ request }) => { asked.push(new URL(request.url).pathname + new URL(request.url).search); });
    await openSheet();
    expect(screen.getByRole('dialog', { name: 'Corriger la définition' })).toBeInTheDocument();
    expect(screen.getAllByRole('button').map((b) => b.textContent)).toEqual(['Enregistrer']);
    fireEvent.change(field(), { target: { value: 'Il miaule' } });
    press('Enregistrer');
    await waitFor(() => expect(sent).toEqual([{ kind: 'replace', oldClueText: CLUE, newClueText: 'Il miaule', puzzleId: 'p1' }]));
    expect(asked.some((url) => url.endsWith('&puzzleId=p1'))).toBe(true);
    expect(asked.filter((url) => /word/i.test(url))).toEqual([]);
    server.events.removeAllListeners();
  });

  it('says at once that two words of the grid have the clue, and saves nothing', async () => {
    server.use(http.get(`${GRID}/v1/corrections/preview`, () => HttpResponse.json({ type: 'https://bliss.example/errors/clue-on-several-words', title: 'x', status: 409 }, { status: 409 })));
    render(<ClueSheet open clue={CLUE} owner={{ puzzleId: 'p1' }} correctionClient={correctionClient} onDone={onDone} onClose={onClose} finalFocusEl={() => null} />);
    expect(await screen.findByText('Deux mots de la grille ont cette définition. Trouve d’abord le bon.')).toBeInTheDocument();
    fireEvent.change(field(), { target: { value: 'Il miaule' } });
    expect(screen.getByRole('button', { name: 'Enregistrer' })).toBeDisabled();
    fireEvent.keyDown(field(), { key: 'Enter' });
    expect(sent).toEqual([]);
  });

  it('keeps what was written when saving fails', async () => {
    server.use(http.post(`${GRID}/v1/corrections`, () => new HttpResponse(null, { status: 500 })));
    await openSheet('CHAT');
    fireEvent.change(field(), { target: { value: 'Il miaule' } });
    press('Enregistrer');
    expect(await screen.findByRole('alert')).toHaveTextContent('Impossible pour le moment. Réessaie.');
    expect(field().value).toBe('Il miaule');
    expect(onDone).not.toHaveBeenCalled();
    expect(onClose).not.toHaveBeenCalled();
  });

  it('asks before deleting, and says when the clue is the only one of its word', async () => {
    server.use(http.post(`${GRID}/v1/corrections`, async ({ request }) => { sent.push(await request.json()); return HttpResponse.json({ type: 'https://bliss.example/errors/last-clue-forbidden', title: 'x', status: 409 }, { status: 409 }); }));
    await openSheet('CHAT');
    press('Supprimer la définition');
    expect(sent).toEqual([]);
    press('Supprimer');
    expect(await screen.findByRole('alert')).toHaveTextContent('C’est la seule définition du mot');
    expect(sent).toEqual([{ kind: 'forbid_clue', oldClueText: CLUE, wordText: 'CHAT' }]);
  });

  it('blocks a word only once its reach is known and the word typed again', async () => {
    const sheet = await openSheet('CHAT');
    press('Bloquer le mot');
    await sheet.findByText('2 grilles à refaire ou à effacer. Le mot ne servira plus.');
    const block = screen.getByRole('button', { name: 'Bloquer' });
    expect(block).toBeDisabled();
    fireEvent.change(screen.getByRole('textbox'), { target: { value: 'chât' } });
    fireEvent.click(block);
    await waitFor(() => expect(onDone).toHaveBeenCalledWith('blocked', ID, undefined));
    expect(sent).toEqual([{ wordText: 'CHAT' }]);
  });

  it('closes with the back gesture and reads well with axe', async () => {
    await openSheet('CHAT');
    await expectAxeClean(document.body);
    act(() => { window.dispatchEvent(new PopStateEvent('popstate')); });
    expect(onClose).toHaveBeenCalled();
  });
});
