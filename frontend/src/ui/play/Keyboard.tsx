import { css } from 'styled-system/css';
import { KeyboardKey } from '@/design-system';
import { ZoomKey, type ZoomProps } from './ZoomToggle';

// AZERTY on-screen keyboard shared by the solo + co-op play screens.
const KEY_ROWS = [
  ['A', 'Z', 'E', 'R', 'T', 'Y', 'U', 'I', 'O', 'P'],
  ['Q', 'S', 'D', 'F', 'G', 'H', 'J', 'K', 'L', 'M'],
  ['W', 'X', 'C', 'V', 'B', 'N'],
] as const;

const keyboard = css({
  '--beside': '5px',
  '--under': '6px',
  display: 'flex',
  flexDirection: 'column',
  gap: '6px',
  alignItems: 'stretch',
  width: '100%',
  // Cap + centre here so the keypad renders identically whatever the wrapper (home dock vs play bottom bar).
  maxWidth: 'var(--keys, 520px)',
  marginInline: 'auto',
  // Whatever the width: a computer has its own keys, and a page zoomed in has no room for these.
  '@media (pointer: fine)': { display: 'none' },
  // Lower where the header and the clue (168 px) leave less than three full rows.
  _lying: { '& button': { height: 'clamp(36px, (100dvh - var(--over-keys, 168px) - env(safe-area-inset-bottom)) / 3, 44px)' } },
});
// Up to 10 keys across, each a tenth of the row (45px = 9 inter-key gaps × 5px).
const keyRow = css({
  display: 'flex',
  gap: '5px',
  justifyContent: 'center',
  '& button': { flex: 'none', width: 'calc((100% - 45px) / 10)', minWidth: 0 },
});
// A wide place at each end, kept empty when there is no view to change: a letter never moves from one grid to another.
const fullRow = css({ display: 'flex', gap: '5px', '& button': { flex: '1 1 0', minWidth: 0 }, '& > :is(:first-child, :last-child)': { flex: '1.65 1 0' } });

export interface KeyboardProps {
  readonly onLetter: (letter: string) => void;
  readonly onBackspace: () => void;
  /** Present where there is a grid to look at from near or far. */
  readonly zoom?: ZoomProps;
}

export function Keyboard({ onLetter, onBackspace, zoom }: KeyboardProps) {
  return (
    <div className={keyboard}>
      {KEY_ROWS.map((rowKeys, r) => {
        const last = r === KEY_ROWS.length - 1;
        return (
          <div key={r} className={last ? fullRow : keyRow}>
            {last ? zoom ? <ZoomKey {...zoom} /> : <span /> : null}
            {rowKeys.map((l) => <KeyboardKey key={l} type="letter" label={l} onPress={() => onLetter(l)} />)}
            {last ? <KeyboardKey type="backspace" onPress={onBackspace} /> : null}
          </div>
        );
      })}
    </div>
  );
}
