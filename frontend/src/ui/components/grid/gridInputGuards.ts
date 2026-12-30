import { PLAIN_FIELD } from '@/ui/lib/plainField';

// opt-outs for autofill, password managers, and writing assistants — all in one place so solo + co-op can't drift
export const GRID_INPUT_GUARDS = {
  ...PLAIN_FIELD,
  inputMode: 'none',
  autoCapitalize: 'characters',
  autoCorrect: 'off',
  spellCheck: false,
  enterKeyHint: 'next',
  'aria-autocomplete': 'none',
  'data-gramm': 'false',
  'data-gramm_editor': 'false',
  'data-enable-grammarly': 'false',
  'data-lt-active': 'false',
} as const;
