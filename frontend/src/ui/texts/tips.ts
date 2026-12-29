import type { MessageKey } from '@/ui/i18n';

/** What regulars know of these grids; each holds for the way our clues are written (docs/clue-style-guide-v2.md). */
export const TIPS = [
  ['tips.sure', 'tips.sure.text'],
  ['tips.verb', 'tips.verb.text'],
  ['tips.agreement', 'tips.agreement.text'],
  ['tips.pronoun', 'tips.pronoun.text'],
  ['tips.short', 'tips.short.text'],
  ['tips.abroad', 'tips.abroad.text'],
  ['tips.sets', 'tips.sets.text'],
  ['tips.wordplay', 'tips.wordplay.text'],
  ['tips.letters', 'tips.letters.text'],
] as const satisfies ReadonlyArray<readonly [title: MessageKey, text: MessageKey]>;
