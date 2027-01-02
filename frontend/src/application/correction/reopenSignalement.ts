import type { SurveyClient } from '@/application/survey';
import { SurveyUndoFailed } from './errors';
import type { CorrectionClient, ReversedKind } from './types';

export interface ReopenSignalementDeps {
  readonly correctionClient: CorrectionClient;
  readonly surveyClient: SurveyClient;
}

export interface ReopenSignalementInput {
  readonly reportId: string;
  readonly oldClueText: string;
  readonly wordText?: string;
}

// Reopen a triaged report (ADR-0116): reverse its correction (grid), then reopen the report (survey).
export async function reopenSignalement(
  { correctionClient, surveyClient }: ReopenSignalementDeps,
  input: ReopenSignalementInput,
): Promise<ReversedKind> {
  const reversedKind = await correctionClient.reverseCorrection(input.oldClueText, input.wordText);
  try {
    await surveyClient.undoSignalement(input.reportId);
  } catch (cause) {
    throw new SurveyUndoFailed(reversedKind, cause);
  }
  return reversedKind;
}
