import type { ReversedKind } from './types';

// 409 from the grid correction surface — forbidding a word's only clue (ADR-0108 §2).
export class LastClueForbidden extends Error {
  constructor() {
    super('last clue forbidden');
    this.name = 'LastClueForbidden';
  }
}

// The server could not tie the clue of a grid to one word (ADR-0108, amendment 2027-01-02).
export class ClueWithoutOneWord extends Error {
  readonly reason: 'absent' | 'several' | 'corrected';
  constructor(reason: ClueWithoutOneWord['reason']) {
    super(`clue without one word: ${reason}`);
    this.name = 'ClueWithoutOneWord';
    this.reason = reason;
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
