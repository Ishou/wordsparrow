import { useState, type ClipboardEvent, type KeyboardEvent, type Ref, type SyntheticEvent } from 'react';
import { css } from 'styled-system/css';
import { LOBBY_CODE_LENGTH, normaliseLobbyCode, readPastedLobbyCode } from '@/domain/game/lobbyCode';
import { t } from '@/ui/i18n';

const field = css({ position: 'relative', display: 'flex', gap: '8px', height: '58px', margin: '18px 0 16px' });
const box = css({
  flex: 1,
  minWidth: 0,
  display: 'flex',
  alignItems: 'center',
  justifyContent: 'center',
  borderRadius: '14px',
  bg: 'ws.surfaceSoft',
  color: 'ws.text',
  fontFamily: 'wsDisplay',
  fontSize: '26px',
  fontWeight: 'semibold',
  boxShadow: 'inset 0 0 0 2px color-mix(in srgb, token(colors.ws.textMuted) 63%, token(colors.ws.surfaceSoft))',
  '&[data-active]': { boxShadow: 'inset 0 0 0 3px token(colors.ws.action)' },
  '&[data-invalid]:not([data-active])': { boxShadow: 'inset 0 0 0 2px token(colors.ws.danger)' },
});
const caret = css({ width: '2px', height: '26px', borderRadius: '1px', bg: 'ws.action' });
// Text and caret are hidden because the boxes draw them; 16px or more keeps iOS from zooming in.
const input = css({
  position: 'absolute',
  inset: 0,
  width: '100%',
  height: '100%',
  padding: 0,
  border: 0,
  outline: 'none',
  bg: 'transparent',
  color: 'transparent',
  caretColor: 'transparent',
  fontSize: '26px',
  cursor: 'text',
  _selection: { bg: 'transparent' },
});

export type JoinCodeProblem = 'character' | 'incomplete' | 'pasted';

export interface JoinCodeFieldProps {
  readonly value: string;
  readonly onChange: (code: string) => void;
  readonly onProblem: (problem: JoinCodeProblem) => void;
  readonly errorId?: string;
  readonly hintId: string;
  readonly inputRef: Ref<HTMLInputElement>;
}

// Letters are not drawn under the finger, so a caret left between two of them would edit the wrong box.
function keepCaretAtEnd({ currentTarget: el }: SyntheticEvent<HTMLInputElement>) {
  const end = el.value.length;
  if (el.selectionStart === el.selectionEnd && el.selectionStart !== end) el.setSelectionRange(end, end);
}

export function JoinCodeField({ value, onChange, onProblem, errorId, hintId, inputRef }: JoinCodeFieldProps) {
  const [focused, setFocused] = useState(false);
  const active = focused ? Math.min(value.length, LOBBY_CODE_LENGTH - 1) : -1;

  const paste = (text: string) => {
    const code = readPastedLobbyCode(text);
    if (code == null) onProblem('pasted');
    else onChange(code);
  };

  const onPaste = (e: ClipboardEvent<HTMLInputElement>) => {
    e.preventDefault();
    paste(e.clipboardData.getData('text'));
  };

  const onKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
    // The disabled submit button also blocks Enter, which would leave the player without a word.
    if (e.key === 'Enter' && value.length < LOBBY_CODE_LENGTH) {
      e.preventDefault();
      onProblem('incomplete');
    }
  };

  const onInput = (raw: string) => {
    // Some Android keyboards insert the clipboard as plain input, without a paste event.
    if (raw.includes('/')) {
      paste(raw.startsWith(value) ? raw.slice(value.length) : raw);
      return;
    }
    const code = normaliseLobbyCode(raw);
    onChange(code);
    if (code.length < Math.min(raw.replace(/\s/g, '').length, LOBBY_CODE_LENGTH)) onProblem('character');
  };

  return (
    <div className={field}>
      {Array.from({ length: LOBBY_CODE_LENGTH }, (_, i) => (
        <span
          key={i}
          className={box}
          aria-hidden="true"
          data-active={i === active || undefined}
          data-invalid={errorId != null || undefined}
        >
          {value[i] ?? (i === active ? <span className={caret} /> : null)}
        </span>
      ))}
      <input
        ref={inputRef}
        className={input}
        type="text"
        value={value}
        onChange={(e) => onInput(e.target.value)}
        onPaste={onPaste}
        onKeyDown={onKeyDown}
        onSelect={keepCaretAtEnd}
        onFocus={() => setFocused(true)}
        onBlur={() => setFocused(false)}
        aria-label={t('join.field')}
        aria-describedby={errorId != null ? `${errorId} ${hintId}` : hintId}
        aria-invalid={errorId != null || undefined}
        autoComplete="off"
        autoCapitalize="characters"
        autoCorrect="off"
        spellCheck={false}
        enterKeyHint="go"
        data-1p-ignore="true"
        data-lpignore="true"
      />
    </div>
  );
}
