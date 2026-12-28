import { css } from 'styled-system/css';
import { KeyboardKey } from '@/design-system';

// AZERTY on-screen keyboard shared by the solo + co-op play screens.
const KEY_ROWS = [
  ['A', 'Z', 'E', 'R', 'T', 'Y', 'U', 'I', 'O', 'P'],
  ['Q', 'S', 'D', 'F', 'G', 'H', 'J', 'K', 'L', 'M'],
  ['W', 'X', 'C', 'V', 'B', 'N'],
] as const;

const keyboard = css({
  display: 'flex',
  flexDirection: 'column',
  gap: '7px',
  alignItems: 'stretch',
  width: '100%',
  // Cap + centre here so the keypad renders identically whatever the wrapper (home dock vs play bottom bar).
  maxWidth: '520px',
  marginInline: 'auto',
  // pointer:fine guards the lg hide — a touch tablet wider than 1024px has no physical keyboard.
  '@media (min-width: 1024px) and (pointer: fine)': { display: 'none' },
});
// Up to 10 keys across, each a tenth of the row (45px = 9 inter-key gaps × 5px).
const keyRow = css({
  display: 'flex',
  gap: '5px',
  justifyContent: 'center',
  '& button': { flex: 'none', width: 'calc((100% - 45px) / 10)', minWidth: 0 },
});
const wideKey = css({ display: 'flex', width: 'calc((100% - 45px) / 10 * 1.6 + 5px)', '&& button': { width: '100%' } });

export interface KeyboardProps {
  readonly onLetter: (letter: string) => void;
  readonly onBackspace: () => void;
}

export function Keyboard({ onLetter, onBackspace }: KeyboardProps) {
  return (
    <div className={keyboard}>
      {KEY_ROWS.map((rowKeys, r) => (
        <div key={r} className={keyRow}>
          {rowKeys.map((l) => <KeyboardKey key={l} type="letter" label={l} onPress={() => onLetter(l)} />)}
          {r === KEY_ROWS.length - 1 ? <span className={wideKey}><KeyboardKey type="backspace" onPress={onBackspace} /></span> : null}
        </div>
      ))}
    </div>
  );
}
