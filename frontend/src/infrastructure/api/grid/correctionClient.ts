// HTTP adapter for the grid corrections surface (ADR-0108); credentials per call since these routes read the maintainer session cookie.

import type { ClientOptions } from 'openapi-fetch';
import type {
  BlocklistPreview,
  CorrectionPreview,
  ReversedKind,
  ClueOwner,
  CorrectionAccepted,
  CorrectionClient,
  CorrectionInput,
  CorrectionProgress,
  WordClue,
} from '@/application/correction';
import { ClueWithoutOneWord, LastClueForbidden } from '@/application/correction';
import { createGridApiClient } from './client';
import type { components } from './types';

export interface GridCorrectionClientOptions {
  readonly baseUrl: string;
  readonly fetch?: ClientOptions['fetch'];
}

const ownerOf = ({ wordText, puzzleId }: ClueOwner) => (wordText ? { wordText } : { puzzleId });

const WITHOUT_ONE_WORD: Readonly<Record<string, ClueWithoutOneWord['reason']>> = {
  'https://bliss.example/errors/clue-not-on-puzzle': 'absent',
  'https://bliss.example/errors/clue-on-several-words': 'several',
  'https://bliss.example/errors/clue-already-corrected': 'corrected',
};

function throwWithoutOneWord(problem: { readonly type: string } | undefined) {
  const reason = problem && WITHOUT_ONE_WORD[problem.type];
  if (reason) throw new ClueWithoutOneWord(reason);
}

function toRequestBody(input: CorrectionInput): components['schemas']['CorrectionRequest'] {
  if (input.kind === 'replace') {
    return {
      kind: 'replace',
      oldClueText: input.oldClueText,
      newClueText: input.newClueText,
      ...ownerOf(input),
    };
  }
  return { kind: 'forbid_clue', oldClueText: input.oldClueText, wordText: input.wordText };
}

export function createGridCorrectionClient(options: GridCorrectionClientOptions): CorrectionClient {
  // Resolve fetch at call time so MSW `.listen()` interception takes effect (openapi-fetch otherwise binds it at creation).
  const fetchImpl: ClientOptions['fetch'] = options.fetch ?? ((...args) => globalThis.fetch(...args));
  const client = createGridApiClient({ baseUrl: options.baseUrl, fetch: fetchImpl });

  const submitCorrection: CorrectionClient['submitCorrection'] = async (input) => {
    const { data, error, response } = await client.POST('/v1/corrections', {
      body: toRequestBody(input),
      credentials: 'include',
    });
    throwWithoutOneWord(error);
    if (response.status === 409) throw new LastClueForbidden();
    if (!data) throw new Error(`submitCorrection failed: ${response.status}`);
    return { correctionId: data.correctionId, backfillStatus: data.backfillStatus } satisfies CorrectionAccepted;
  };

  const getCorrectionProgress: CorrectionClient['getCorrectionProgress'] = async (correctionId) => {
    const { data, response } = await client.GET('/v1/corrections/{correctionId}', {
      params: { path: { correctionId } },
      credentials: 'include',
    });
    if (!data) throw new Error(`getCorrectionProgress failed: ${response.status}`);
    return {
      correctionId: data.correctionId,
      kind: data.kind,
      backfillStatus: data.backfillStatus,
      gridsMatched: data.gridsMatched,
      gridsPatched: data.gridsPatched,
    } satisfies CorrectionProgress;
  };

  const blocklistWord: CorrectionClient['blocklistWord'] = async (input) => {
    const { data, response } = await client.POST('/v1/corrections/blocklist-word', {
      body: { wordText: input.wordText, ...(input.reason ? { reason: input.reason } : {}) },
      credentials: 'include',
    });
    if (!data) throw new Error(`blocklistWord failed: ${response.status}`);
    return { correctionId: data.correctionId, backfillStatus: data.backfillStatus } satisfies CorrectionAccepted;
  };

  const previewBlocklist: CorrectionClient['previewBlocklist'] = async (word) => {
    const { data, response } = await client.GET('/v1/corrections/blocklist-preview', {
      params: { query: { word } },
      credentials: 'include',
    });
    if (!data) throw new Error(`previewBlocklist failed: ${response.status}`);
    return { affectedDailies: data.affectedDailies, affectedSolo: data.affectedSolo } satisfies BlocklistPreview;
  };

  const previewCorrection: CorrectionClient['previewCorrection'] = async (oldClueText, owner) => {
    const { data, error, response } = await client.GET('/v1/corrections/preview', {
      params: { query: { oldClueText, ...ownerOf(owner) } },
      credentials: 'include',
    });
    throwWithoutOneWord(error);
    if (!data) throw new Error(`previewCorrection failed: ${response.status}`);
    return { affectedDailies: data.affectedDailies, affectedSolo: data.affectedSolo } satisfies CorrectionPreview;
  };

  const reverseCorrection: CorrectionClient['reverseCorrection'] = async (oldClueText, owner) => {
    const { data, response } = await client.POST('/v1/corrections/reverse', {
      body: { oldClueText, ...ownerOf(owner) },
      credentials: 'include',
    });
    if (!data) throw new Error(`reverseCorrection failed: ${response.status}`);
    return data.reversedKind satisfies ReversedKind;
  };

  const listWordClues: CorrectionClient['listWordClues'] = async (word) => {
    const { data, response } = await client.GET('/v1/words/{word}/clues', {
      params: { path: { word } },
      credentials: 'include',
    });
    if (!data) throw new Error(`listWordClues failed: ${response.status}`);
    return data.clues.map((c) => ({ text: c.text, theme: c.theme })) satisfies WordClue[];
  };

  return { submitCorrection, getCorrectionProgress, blocklistWord, previewBlocklist, previewCorrection, reverseCorrection, listWordClues };
}
