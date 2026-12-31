import { useState, type ClipboardEvent, type KeyboardEvent, type Ref, type SyntheticEvent } from 'react';
import { css } from 'styled-system/css';
import { LOBBY_CODE_LENGTH, normaliseLobbyCode, readPastedLobbyCode } from '@/domain/game/lobbyCode';
import { t } from '@/ui/i18n';
import { PlainField } from '@/ui/page/PlainField';

const field = css({ position: 'relative', display: 'flex', flexWrap: 'wrap', gap: '8px', margin: '18px 0 16px' });
// Two halves, so that letters made twice as large by the device go on two lines of three, inside their boxes.
const half = css({ flex: 1, display: 'flex', gap: '8px', height: '58px' });
const box = css({
  flex: 1,
  minWidth: '1.15em',
  display: 'flex',
  alignItems: 'center',
  justifyContent: 'center',
  borderRadius: 'wsCodeBox',
  bg: 'ws.surfaceSoft',
  color: 'ws.text',
  fontFamily: 'wsDisplay',
  fontSize: '26px',
  fontWeight: 'semibold',
  '@media (max-width: 359px)': { fontSize: '22px' },
  boxShadow: 'inset 0 0 0 2px token(colors.ws.controlLine)',
  '&[data-active]': { boxShadow: 'inset 0 0 0 3px token(colors.ws.action)' },
  '&[data-invalid]:not([data-active])': { boxShadow: 'inset 0 0 0 2.5px token(colors.ws.danger)' },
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

const PLACES = Array.from({ length: LOBBY_CODE_LENGTH }, (_, i) => i);
const HALVES = [PLACES.slice(0, LOBBY_CODE_LENGTH / 2), PLACES.slice(LOBBY_CODE_LENGTH / 2)];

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
      {HALVES.map((places) => (
        <span key={places[0]} className={half} aria-hidden="true">
          {places.map((i) => (
            <span key={i} className={box} data-active={i === active || undefined} data-invalid={errorId != null || undefined}>
              {value[i] ?? (i === active ? <span className={caret} /> : null)}
            </span>
          ))}
        </span>
      ))}
      <PlainField
        ref={inputRef}
        className={input}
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
        autoCapitalize="characters"
        autoCorrect="off"
        spellCheck={false}
        enterKeyHint="go"
      />
    </div>
  );
}
