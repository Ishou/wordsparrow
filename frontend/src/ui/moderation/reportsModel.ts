import type { ClueOwner } from '@/application/correction';
import type { ReportReason, ReportSurface, SignalementDecision, SignalementHistoryItem, SignalementSummary } from '@/application/survey';
import { t, type MessageKey } from '@/ui/i18n';

export const REASON = {
  mot_offensant: 'reports.reason.offensiveWord', definition_offensante: 'reports.reason.offensiveClue', erreur_sens: 'reports.reason.meaning', erreur_grammaire: 'reports.reason.grammar', definition_revele: 'reports.reason.givesAway',
  ambigu: 'reports.reason.ambiguous', trop_facile: 'reports.reason.tooEasy', trop_difficile: 'reports.reason.tooHard', autre: 'reports.reason.other',
} as const satisfies Record<ReportReason, MessageKey>;
const SURFACE = { daily: 'reports.where.daily', solo: 'reports.where.solo', multiplayer: 'reports.where.multiplayer', mini_game: 'reports.where.miniGame' } as const satisfies Record<ReportSurface, MessageKey>;
const HARM: ReadonlySet<ReportReason> = new Set(['mot_offensant', 'definition_offensante']);

/** Everything reported about one clue of one word: one decision settles it all. */
export interface ReportedClue {
  readonly key: string;
  readonly word?: string;
  readonly clue: string;
  readonly reportIds: readonly string[];
  readonly count: number;
  readonly reasons: ReadonlyArray<{ readonly reason: ReportReason; readonly count: number }>;
  readonly notes: readonly string[];
  readonly where: string | null;
  /** Absent when neither the word nor the grid is known: no correction could stay on one word. */
  readonly owner?: ClueOwner;
  /** Only a grid of the day opens by its link. */
  readonly gridToOpen?: string;
  readonly latestAt: string;
  readonly mine: boolean;
  readonly harm: boolean;
}

interface Reported { readonly wordText: string | null; readonly clueText: string; readonly puzzleId: string | null }

// Without the word, the same clue in two grids may be that of two words.
const keyOf = ({ wordText, clueText, puzzleId }: Reported) => JSON.stringify([wordText, clueText, wordText ? null : puzzleId]);
const ownerOf = ({ wordText, puzzleId }: Reported): ClueOwner | undefined => (wordText ? { wordText } : puzzleId ? { puzzleId } : undefined);


function groupBy<T>(items: readonly T[], key: (item: T) => string): Map<string, T[]> {
  const groups = new Map<string, T[]>();
  for (const item of items) groups.set(key(item), [...(groups.get(key(item)) ?? []), item]);
  return groups;
}

export function byClue(items: readonly SignalementSummary[]): ReportedClue[] {
  const newestFirst = [...items].sort((a, b) => b.latestAt.localeCompare(a.latestAt));
  const clues = [...groupBy(newestFirst, keyOf)].map(([key, group]): ReportedClue => {
    const latest = group[0]!;
    const reasons = [...groupBy(group, ({ reason }) => reason).values()].map((same) => ({ reason: same[0]!.reason, count: same.reduce((sum, { count }) => sum + count, 0) }));
    return {
      key, word: latest.wordText ?? undefined, clue: latest.clueText, reportIds: group.map(({ reportId }) => reportId), count: reasons.reduce((sum, { count }) => sum + count, 0),
      reasons: reasons.sort((a, b) => b.count - a.count), notes: group.flatMap(({ latestNote }) => latestNote ?? []),
      where: latest.surface && t(SURFACE[latest.surface]), owner: ownerOf(latest), gridToOpen: latest.surface === 'daily' ? latest.puzzleId ?? undefined : undefined,
      latestAt: latest.latestAt, mine: group.some(({ mine }) => mine), harm: group.some(({ reason }) => HARM.has(reason)),
    };
  });
  return clues.sort((a, b) => Number(b.harm) - Number(a.harm));
}

/** One decision of the maintainer about a clue. */
export interface HandledClue {
  readonly key: string;
  readonly word?: string;
  readonly clue: string;
  readonly owner?: ClueOwner;
  readonly reasons: readonly ReportReason[];
  readonly decision: SignalementDecision;
  readonly triagedAt: string;
  readonly reportIds: readonly string[];
}

// One decision of the page reaches the server as one call per group, a moment apart.
const SAME_DECISION_MS = 60_000;

export function handledByClue(newestFirst: readonly SignalementHistoryItem[]): HandledClue[] {
  const handled: HandledClue[] = [];
  const latest = new Map<string, number>();
  for (const item of newestFirst) {
    const key = `${item.decision}${keyOf(item)}`;
    const at = latest.get(key);
    const same = at === undefined ? undefined : handled[at];
    if (at !== undefined && same && Date.parse(same.triagedAt) - Date.parse(item.triagedAt) < SAME_DECISION_MS) {
      handled[at] = { ...same, reasons: [...new Set([...same.reasons, item.reason])], reportIds: [...same.reportIds, item.reportId] };
    } else {
      latest.set(key, handled.length);
      handled.push({ key: item.reportId, word: item.wordText ?? undefined, clue: item.clueText, owner: ownerOf(item), reasons: [item.reason], decision: item.decision, triagedAt: item.triagedAt, reportIds: [item.reportId] });
    }
  }
  return handled;
}
