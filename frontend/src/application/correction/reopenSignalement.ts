import type { SurveyClient } from '@/application/survey';
import { SurveyUndoFailed } from './errors';
import type { ClueOwner, CorrectionClient, ReversedKind } from './types';

export interface ReopenSignalementDeps {
  readonly correctionClient: CorrectionClient;
  readonly surveyClient: SurveyClient;
}

export interface ReopenSignalementInput {
  readonly reportId: string;
  readonly oldClueText: string;
  /** Absent when neither the word nor the grid is known: nothing is reversed, since it could be the correction of another word. */
  readonly owner?: ClueOwner;
}

// Reopen a triaged report (ADR-0116): reverse its correction (grid), then reopen the report (survey).
export async function reopenSignalement(
  { correctionClient, surveyClient }: ReopenSignalementDeps,
  input: ReopenSignalementInput,
): Promise<ReversedKind> {
  const reversedKind = input.owner ? await correctionClient.reverseCorrection(input.oldClueText, input.owner) : null;
  try {
    await surveyClient.undoSignalement(input.reportId);
  } catch (cause) {
    throw new SurveyUndoFailed(reversedKind, cause);
  }
  return reversedKind;
}
