import type { ReversedKind } from './types';

// 409 from the grid correction surface — forbidding a word's only clue (ADR-0108 §2).
export class LastClueForbidden extends Error {
  constructor() {
    super('last clue forbidden');
    this.name = 'LastClueForbidden';
  }
}

// The grid correction was already reversed but re-triaging the report failed (ADR-0116 §3) — retry the survey step only; re-reversing is a no-op.
export class SurveyUndoFailed extends Error {
  readonly reversedKind: ReversedKind;
  constructor(reversedKind: ReversedKind, cause?: unknown) {
    super('survey undo failed');
    this.name = 'SurveyUndoFailed';
    this.reversedKind = reversedKind;
    this.cause = cause;
  }
}
