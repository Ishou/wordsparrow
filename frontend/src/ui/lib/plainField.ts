/** For words of the player's own: Chrome on Android puts passwords, cards and addresses above the keyboard of any one-line field but a search, whatever its `autocomplete`. */
export const PLAIN_FIELD = {
  type: 'search',
  role: 'textbox',
  autoComplete: 'off',
  // Left out, a search field turns the Enter key into a magnifier.
  enterKeyHint: 'done',
  'data-1p-ignore': '',
  'data-lpignore': 'true',
  'data-bwignore': 'true',
  'data-form-type': 'other',
} as const;

/** For words worth the suggestions of the phone's keyboard: both attributes ask Android to keep them, which a bare search field does not get. */
export const WRITING_FIELD = { ...PLAIN_FIELD, autoComplete: 'on', inputMode: 'text' } as const;
