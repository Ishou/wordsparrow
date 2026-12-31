import { css, cx } from 'styled-system/css';

// With forced colours a ground says nothing: the ink the system keeps for this does.
export const forcedNotReady = css({ _disabled: { cursor: 'not-allowed' }, _notReady: { '@media (forced-colors: active)': { color: 'GrayText' } }, '&[aria-busy=true]': { cursor: 'progress' } });

/** Words alone, or a line of a card, that cannot be pressed yet. A button held by a request says `aria-busy` and keeps its look: half a second of another colour is a blink. */
export const wordsNotReady = cx(forcedNotReady, css({ _notReady: { color: 'ws.textMuted' } }));
/** A quiet button that cannot be pressed yet stays quiet. */
export const quietNotReady = cx(forcedNotReady, css({ _notReady: { bg: 'ws.surfaceSoft', color: 'ws.textMuted', boxShadow: 'none' } }));
/** A main button that cannot be pressed yet: pale rose, never faded, since an opacity takes the words with it. */
export const notReady = cx(forcedNotReady, css({ _notReady: { bg: 'ws.actionSoft', color: 'ws.onActionSoft', boxShadow: 'none' } }));
