// Frontend application layer. Per ADR-0002 §7, this layer holds use-cases
// and ports orchestrating domain types and infrastructure ports. It
// depends on `domain/` only; concrete adapters live in `infrastructure/`.
export type {
  DailySummariesPage,
  DailySummary,
  FilledCellInput,
  ListDailySummariesOptions,
  PuzzleRepository,
  PuzzleSolver,
  ValidationResult,
  VerifyCellVerdict,
  VerifyErrorKind,
  VerifyResult,
} from './puzzle';
export { VerifyRequestError } from './puzzle';
export { CustomPuzzleError } from './puzzle';
export type { CustomPuzzleErrorKind, CustomPuzzles, CustomPuzzleSettings, CustomPuzzleSummary } from './puzzle';
export type { GridSolution, DailySolutions, PaperGrid, PaperGrids } from './puzzle';
export { readPaperNumber, solverFrom } from './puzzle';
export { fetchAllDailySummaries } from './puzzle';
export type {
  SampleWord,
  SampleWordsOptions,
  WordsRepository,
} from './words';
export type {
  AuthClient,
  GetMeResult,
  LinkedProvider,
  WhoAmIResult,
} from './auth';
export { InvalidDisplayNameError } from './auth';
export type { ApiErrorCode } from './errors';
export { apiErrorCode } from './errors';
export { authoredMakings, AuthoredPuzzleError } from './puzzle';
export type { AuthoredDrafts, AuthoredMaking, AuthoredMakings, MakingState, AuthoredPuzzleErrorKind, AuthoredPuzzles, AuthoredPuzzleSummary, Draft, GridReportReason } from './puzzle';
export type { GridModeration, ModeratedGrid, RemovedGrid, ReportedGrid } from './puzzle';
