import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import type { CorrectionClient, CorrectionProgress } from '@/application/correction';
import type { SignalementSummary, SurveyClient } from '@/application/survey';
import { ClueCard } from '@/ui/moderation/ClueCard';
import { byClue } from '@/ui/moderation/reportsModel';
import { expectAxeClean } from '@/test/a11y';

const report = (over: Partial<SignalementSummary> = {}): SignalementSummary => ({
  reportId: 'r1', wordText: 'CHAT', clueText: 'Animal qui miaule', reason: 'erreur_sens', surface: 'daily', puzzleId: 'p1', count: 1, latestNote: null, latestAt: '2026-07-11T10:00:00Z', mine: false, ...over,
});

describe('reports gathered by clue', () => {
  it('makes one card of every reason and grid of a clue, counting each report', () => {
    const [clue, ...others] = byClue([
      report({ count: 2, latestNote: 'contre-sens' }),
      report({ reportId: 'r2', reason: 'ambigu', puzzleId: 'p2', surface: 'solo', count: 3, latestNote: 'ou TIGRE', latestAt: '2026-07-12T10:00:00Z', mine: true }),
      report({ reportId: 'r3', puzzleId: 'p3', count: 2 }),
    ]);
    expect(others).toEqual([]);
    expect(clue).toMatchObject({ reportIds: ['r2', 'r1', 'r3'], count: 7, reasons: [{ reason: 'erreur_sens', count: 4 }, { reason: 'ambigu', count: 3 }], notes: ['ou TIGRE', 'contre-sens'], where: 'Grille libre', owner: { wordText: 'CHAT' }, gridToOpen: undefined, mine: true });
  });

  it('keeps apart two words that share a clue, and puts what hurts first, then the latest', () => {
    const clues = byClue([
      report(), report({ reportId: 'r2', wordText: 'LYNX', latestAt: '2026-07-12T10:00:00Z' }), report({ reportId: 'r3', wordText: 'INJURE', reason: 'mot_offensant', latestAt: '2026-07-01T10:00:00Z' }),
    ]);
    expect(clues.map(({ word }) => word)).toEqual(['INJURE', 'LYNX', 'CHAT']);
  });
});

describe('a reported clue whose word is unknown', () => {
  const unknown = (over: Partial<SignalementSummary> = {}) => report({ wordText: null, ...over });

  it('makes one card for each grid, since each may hold another word', () => {
    const clues = byClue([unknown(), unknown({ reportId: 'r2', reason: 'ambigu' }), unknown({ reportId: 'r3', puzzleId: 'p2', surface: 'solo' })]);
    expect(clues.map(({ owner, reportIds }) => [owner, reportIds])).toEqual([[{ puzzleId: 'p1' }, ['r1', 'r2']], [{ puzzleId: 'p2' }, ['r3']]]);
  });

  it('is corrected in its grid', async () => {
    const { correctionClient } = open([unknown({ surface: 'solo' })]);
    press('Corriger Animal qui miaule');
    fireEvent.change(await screen.findByRole('textbox', { name: 'Définition' }), { target: { value: 'Il miaule' } });
    press('Enregistrer');
    await waitFor(() => expect(correctionClient.submitCorrection).toHaveBeenCalledWith({ kind: 'replace', oldClueText: 'Animal qui miaule', newClueText: 'Il miaule', puzzleId: 'p1' }));
    expect(correctionClient.previewCorrection).toHaveBeenCalledWith('Animal qui miaule', { puzzleId: 'p1' });
  });

  it('can only be filed when its grid is unknown too', () => {
    open([unknown({ puzzleId: null, surface: 'mini_game' })]);
    expect(screen.queryByRole('button', { name: /^Corriger/ })).toBeNull();
    expect(screen.getByRole('button', { name: 'Classer Animal qui miaule' })).toBeEnabled();
  });
});

const accepted = { correctionId: 'c1', backfillStatus: 'pending' } as const;
function open(reports: SignalementSummary[] = [report({ surface: 'solo' }), report({ reportId: 'r2', surface: 'solo', reason: 'ambigu' })], over: Partial<SurveyClient> = {}, progress: Partial<CorrectionProgress> = {}) {
  const surveyClient = { decideSignalement: vi.fn().mockResolvedValue(undefined), undoSignalement: vi.fn().mockResolvedValue(undefined), ...over } as unknown as SurveyClient;
  const correctionClient = {
    previewCorrection: vi.fn().mockResolvedValue({ affectedDailies: 1, affectedSolo: 1 }), submitCorrection: vi.fn().mockResolvedValue(accepted),
    getCorrectionProgress: vi.fn().mockResolvedValue({ correctionId: 'c1', kind: 'replace', backfillStatus: 'done', gridsMatched: 2, gridsPatched: 2, ...progress }),
  } as unknown as CorrectionClient;
  const { container } = render(<ClueCard reported={byClue(reports)[0]!} surveyClient={surveyClient} correctionClient={correctionClient} />);
  return { surveyClient, correctionClient, container };
}
const press = (name: string) => fireEvent.click(screen.getByRole('button', { name }));
async function correct(text: string) {
  press('Corriger CHAT');
  fireEvent.change(await screen.findByRole('textbox', { name: 'Définition' }), { target: { value: text } });
  press('Enregistrer');
}

describe('the card of a reported clue', () => {
  it('says what is reported, and reads well with axe', async () => {
    const { container } = open([report({ count: 2, latestNote: 'contre-sens', mine: true })]);
    for (const text of ['CHAT', 'Animal qui miaule', 'Ne colle pas au mot', '2 fois', '« contre-sens »', /^Dont toi, Grille du jour, /]) expect(screen.getByText(text)).toBeInTheDocument();
    await expectAxeClean(container);
  });

  it('names a clue whose word is unknown by its text', () => {
    open([report({ wordText: null })]);
    expect(screen.getByRole('heading', { name: 'Mot inconnu' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Classer Animal qui miaule' })).toBeInTheDocument();
  });

  it('files every report of the clue, keeps the focus, and takes it back', async () => {
    const { surveyClient } = open();
    press('Classer CHAT');
    expect(await screen.findByRole('status')).toHaveTextContent('Classé');
    await waitFor(() => expect(screen.getByRole('status')).toHaveFocus());
    expect(vi.mocked(surveyClient.decideSignalement).mock.calls).toEqual([['r1', 'dismiss'], ['r2', 'dismiss']]);
    press('Annuler');
    expect(await screen.findByRole('button', { name: 'Classer CHAT' })).toBeInTheDocument();
    expect(vi.mocked(surveyClient.undoSignalement).mock.calls).toEqual([['r1'], ['r2']]);
  });

  it('stays to settle when filing fails', async () => {
    open(undefined, { decideSignalement: vi.fn().mockRejectedValue(new Error('offline')) });
    press('Classer CHAT');
    expect(await screen.findByRole('button', { name: 'Réessayer CHAT' })).toBeEnabled();
    expect(screen.getByRole('alert')).toHaveTextContent('Impossible pour le moment');
  });

  it('shows the corrected clue, settles its reports and follows the grids', async () => {
    const { surveyClient, correctionClient } = open();
    await correct('Il miaule');
    expect(await screen.findByText('Corrigée, 2 grilles à jour')).toBeInTheDocument();
    expect(screen.getByText('Il miaule', { selector: 'p' })).toBeInTheDocument();
    expect(correctionClient.submitCorrection).toHaveBeenCalledWith({ kind: 'replace', oldClueText: 'Animal qui miaule', newClueText: 'Il miaule', wordText: 'CHAT' });
    expect(vi.mocked(surveyClient.decideSignalement).mock.calls).toEqual([['r1', 'action'], ['r2', 'action']]);
  });

  it('retries only the decision when the correction went through without it', async () => {
    const decideSignalement = vi.fn().mockRejectedValueOnce(new Error('offline')).mockResolvedValue(undefined);
    const { correctionClient } = open([report({ surface: 'solo' })], { decideSignalement }, { backfillStatus: 'failed' });
    await correct('Il miaule');
    expect(await screen.findByText('Corrigée, mais pas classé')).toBeInTheDocument();
    // The sheet still hides the card from assistive technology until it has closed.
    fireEvent.click(await screen.findByRole('button', { name: 'Réessayer' }));
    expect(await screen.findByText('Corrigée, mais des grilles ne sont pas à jour')).toBeInTheDocument();
    await waitFor(() => expect(decideSignalement).toHaveBeenCalledTimes(2));
    expect(correctionClient.submitCorrection).toHaveBeenCalledOnce();
  });
});
