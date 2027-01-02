// Application layer barrel for the maintainer clue-correction surface (ADR-0108).

export type {
  BackfillStatus,
  BlocklistPreview,
  CorrectionPreview,
  ReversedKind,
  ClueOwner,
  BlocklistWordInput,
  CorrectionAccepted,
  CorrectionClient,
  CorrectionInput,
  CorrectionKind,
  CorrectionProgress,
  ForbidClueCorrectionInput,
  ReplaceCorrectionInput,
  WordClue,
} from './types';

export { ClueWithoutOneWord, LastClueForbidden, SurveyUndoFailed } from './errors';

export type { ReopenSignalementDeps, ReopenSignalementInput } from './reopenSignalement';
export { reopenSignalement } from './reopenSignalement';
