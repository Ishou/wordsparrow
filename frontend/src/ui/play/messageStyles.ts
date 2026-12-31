import { css, cx } from 'styled-system/css';

const message = css({
  textAlign: 'center',
  padding: '3px 10px',
  borderRadius: 'wsMessage',
  fontFamily: 'wsUi',
  fontWeight: 'semibold',
  fontSize: '13px',
  lineHeight: '16px',
  textWrap: 'balance',
  border: '0.5px solid token(colors.ws.glassBorder)',
  boxShadow: 'wsMessage',
});
/** A short word in the place the play screen keeps for it. */
export const messageInfo = cx(message, css({ color: 'ws.jadeInk', bg: 'ws.card' }));
/** A failure the player can act on (e.g. 401 → "Connecte-toi…"). */
export const messageError = cx(message, css({ color: 'ws.sakuraDark', bg: 'ws.hintErrorBg' }));
