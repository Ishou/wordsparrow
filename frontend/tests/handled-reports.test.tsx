import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { RouterProvider, createMemoryHistory, createRootRoute, createRouter } from '@tanstack/react-router';
import { describe, expect, it, vi } from 'vitest';
import type { CorrectionClient } from '@/application/correction';
import type { SignalementHistoryItem, SurveyClient } from '@/application/survey';
import { HandledScreen } from '@/ui/moderation/HandledScreen';
import { handledByClue } from '@/ui/moderation/reportsModel';
import { expectAxeClean } from '@/test/a11y';

const handled = (over: Partial<SignalementHistoryItem> = {}): SignalementHistoryItem => ({
  reportId: 'r1', wordText: 'CHAT', clueText: 'Animal qui miaule', reason: 'erreur_sens', surface: 'daily', puzzleId: 'p1', note: null, decision: 'action', triagedAt: '2026-07-11T10:00:01Z', ...over,
});

describe('handled reports gathered by decision', () => {
  it('makes one of the groups a decision settled, and keeps another decision apart', () => {
    const list = handledByClue([
      handled(),
      handled({ reportId: 'r2', reason: 'ambigu', triagedAt: '2026-07-11T10:00:00Z' }),
      handled({ reportId: 'r3', decision: 'dismiss', triagedAt: '2026-07-11T10:00:00Z' }),
      handled({ reportId: 'r4', triagedAt: '2026-07-01T10:00:00Z' }),
    ]);
    expect(list.map(({ reportIds }) => reportIds)).toEqual([['r1', 'r2'], ['r3'], ['r4']]);
    expect(list[0]?.reasons).toEqual(['erreur_sens', 'ambigu']);
  });
});

async function open(items: SignalementHistoryItem[], { withCorrections = true, ...over }: { withCorrections?: boolean; undoSignalement?: SurveyClient['undoSignalement']; reverseCorrection?: CorrectionClient['reverseCorrection'] } = {}) {
  const undoSignalement = vi.fn(over.undoSignalement ?? (async () => {}));
  const reverseCorrection = vi.fn(over.reverseCorrection ?? (async () => 'replace' as const));
  const surveyClient = { listHandledSignalements: async () => items, undoSignalement } as unknown as SurveyClient;
  const correctionClient = withCorrections ? ({ reverseCorrection } as unknown as CorrectionClient) : undefined;
  const root = createRootRoute({ component: () => <HandledScreen surveyClient={surveyClient} correctionClient={correctionClient} /> });
  const { container } = render(<RouterProvider router={createRouter({ routeTree: root, history: createMemoryHistory() })} />);
  await screen.findByRole('heading', { level: 1, name: 'Historique' });
  return { undoSignalement, reverseCorrection, container };
}
const reopen = async () => {
  fireEvent.click(await screen.findByRole('button', { name: 'Rouvrir CHAT' }));
  await screen.findByRole('alertdialog', { name: 'Rouvrir ce signalement ?' });
};
const confirm = () => fireEvent.click(screen.getByRole('button', { name: 'Rouvrir' }));

describe('the history of reports', () => {
  it('tells what was corrected from what was filed, and reads well with axe', async () => {
    const { container } = await open([handled(), handled({ reportId: 'r2', wordText: 'LYNX', decision: 'dismiss' })]);
    expect((await screen.findAllByTestId('handled-clue')).map((card) => card.textContent)).toEqual([expect.stringMatching(/^CHATTraité/), expect.stringMatching(/^LYNXClassé/)]);
    await expectAxeClean(container);
  });

  it('asks, then cancels the correction and reopens every report of the decision', async () => {
    const { undoSignalement, reverseCorrection } = await open([handled(), handled({ reportId: 'r2', reason: 'ambigu' })]);
    await reopen();
    expect(screen.getByText(/La correction est annulée/)).toBeInTheDocument();
    expect(reverseCorrection).not.toHaveBeenCalled();
    confirm();
    expect(await screen.findByText('Rouvert')).toBeInTheDocument();
    expect(reverseCorrection).toHaveBeenCalledWith('Animal qui miaule', { wordText: 'CHAT' });
    expect(undoSignalement.mock.calls).toEqual([['r1'], ['r2']]);
  });

  it.each([
    ['in its grid when the word is unknown', 'p1', [['Animal qui miaule', { puzzleId: 'p1' }]]],
    ['not at all when the grid is unknown too', null, []],
  ])('cancels the correction %s', async (_, puzzleId, reversed) => {
    const { undoSignalement, reverseCorrection } = await open([handled({ wordText: null, puzzleId })]);
    fireEvent.click(await screen.findByRole('button', { name: 'Rouvrir Animal qui miaule' }));
    await screen.findByRole('alertdialog', { name: 'Rouvrir ce signalement ?' });
    confirm();
    expect(await screen.findByText('Rouvert')).toBeInTheDocument();
    expect(reverseCorrection.mock.calls).toEqual(reversed);
    expect(undoSignalement.mock.calls).toEqual([['r1']]);
  });

  it('changes nothing when cancelled', async () => {
    const { undoSignalement, reverseCorrection } = await open([handled()]);
    await reopen();
    fireEvent.click(screen.getByRole('button', { name: 'Annuler' }));
    await waitFor(() => expect(screen.queryByRole('alertdialog')).toBeNull());
    expect(undoSignalement).not.toHaveBeenCalled();
    expect(reverseCorrection).not.toHaveBeenCalled();
  });

  it('touches no correction for a report that was only filed', async () => {
    const { undoSignalement, reverseCorrection } = await open([handled({ decision: 'dismiss' })]);
    await reopen();
    expect(screen.getByText('Il revient parmi ceux à traiter.')).toBeInTheDocument();
    confirm();
    await waitFor(() => expect(undoSignalement).toHaveBeenCalledWith('r1'));
    expect(reverseCorrection).not.toHaveBeenCalled();
  });

  it.each([
    ['the correction stays', { reverseCorrection: async () => { throw new Error('offline'); } }, 'Impossible pour le moment. Réessaie.'],
    ['the correction is cancelled but the report is not reopened', { undoSignalement: async () => { throw new Error('offline'); } }, 'La correction est annulée, mais le signalement n’est pas rouvert. Réessaie.'],
  ])('says so when %s, and can be tried again', async (_, over, text) => {
    await open([handled()], over);
    await reopen();
    confirm();
    expect(await screen.findByRole('alert')).toHaveTextContent(text);
    expect(screen.getByRole('button', { name: 'Rouvrir' })).toBeEnabled();
  });

  it('does not reopen a correction it cannot cancel', async () => {
    await open([handled()], { withCorrections: false });
    expect(await screen.findByText('CHAT')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Rouvrir/ })).toBeNull();
  });

  it('says when nothing was settled', async () => {
    await open([]);
    expect(await screen.findByRole('heading', { name: 'Rien pour le moment' })).toBeInTheDocument();
  });
});
