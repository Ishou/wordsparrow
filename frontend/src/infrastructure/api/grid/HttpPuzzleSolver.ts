import {
  VerifyRequestError,
  type FilledCellInput,
  type PuzzleSolver,
  type ValidationResult,
  type VerifyResult,
} from '@/application';
import { createGridApiClient, type GridApiClient } from './client';

// Problem bodies become an `Error.message` for `validate` and a typed `VerifyRequestError` for `verify`, by status alone (ADR-0003 §6).
export interface HttpPuzzleSolverOptions {
  readonly baseUrl: string;
  readonly fetch?: typeof globalThis.fetch;
}

export function createHttpPuzzleSolver(
  options: HttpPuzzleSolverOptions | { readonly client: GridApiClient },
): PuzzleSolver {
  const client =
    'client' in options
      ? options.client
      : createGridApiClient({ baseUrl: options.baseUrl, fetch: options.fetch });

  return {
    async validate(
      puzzleId: string,
      filledCells: ReadonlyArray<FilledCellInput>,
    ): Promise<ValidationResult> {
      const { data, error, response } = await client.POST(
        '/v1/puzzles/{puzzleId}/validate',
        {
          params: { path: { puzzleId } },
          // Spread to a plain array so a `ReadonlyArray<…>` caller still
          // satisfies the openapi-fetch mutable-array body type.
          body: { filledCells: [...filledCells] },
        },
      );
      if (error || !data) {
        const detail =
          error?.detail ?? error?.title ?? `HTTP ${response.status}`;
        throw new Error(`puzzle validate failed: ${detail}`);
      }
      return { solved: data.solved };
    },

    async verify(
      puzzleId: string,
      cells: ReadonlyArray<FilledCellInput>,
    ): Promise<VerifyResult> {
      const { data, error, response } = await client.POST(
        '/v1/puzzles/{puzzleId}/verify',
        {
          params: { path: { puzzleId } },
          // credentials: /verify needs the identity session cookie; public reads stay anonymous and cacheable (ADR-0099).
          credentials: 'include',
          body: { cells: [...cells] },
        },
      );
      if (error || !data) {
        const detail =
          error?.detail ?? error?.title ?? `HTTP ${response.status}`;
        if (response.status === 429) {
          // The 429 body is a VerifyCooldownProblem; narrow off the error union to read the countdown extension member.
          const seconds =
            error && 'secondsUntilNextVerify' in error
              ? error.secondsUntilNextVerify
              : null;
          throw new VerifyRequestError('cooldown-active', seconds, detail);
        }
        if (response.status === 401) {
          throw new VerifyRequestError('auth-required', null, detail);
        }
        throw new VerifyRequestError('transient', null, detail);
      }
      return {
        cells: data.cells.map((c) => ({
          row: c.row,
          column: c.column,
          correct: c.correct,
        })),
        secondsUntilNextVerify: data.secondsUntilNextVerify,
      };
    },
  };
}
