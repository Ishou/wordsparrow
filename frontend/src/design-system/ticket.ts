import { css, cx } from 'styled-system/css';
import { forcedNotReady } from './notReady';

const punched = (side: 'left' | 'right') => `radial-gradient(circle 9px at ${side} center, transparent 97%, var(--ticket))`;
const stub = 'repeating-linear-gradient(var(--ticket-dots) 0 2px, transparent 2px 5px)';

/** The main action of a page: a ticket, punched on both sides. Its shape is in its ground, so that a ring around it is never cut. */
export const ticket = cx(css({
  '--ticket': 'token(colors.ws.ticket)', '--ticket-edge': 'token(colors.ws.ticketEdge)', '--ticket-dots': 'token(colors.ws.ticketDots)',
  borderRadius: 'wsTicket', color: 'ws.onTicket', textWrap: 'balance',
  backgroundImage: `${stub}, ${stub}, linear-gradient(var(--ticket-edge), var(--ticket-edge)), ${punched('left')}, ${punched('right')}`,
  backgroundPosition: 'left clamp(12px, 5%, 17px) center, right clamp(12px, 5%, 17px) center, top, left, right',
  backgroundSize: '2px calc(100% - 14px), 2px calc(100% - 14px), 100% 1.5px, 51% 100%, 51% 100%',
  backgroundRepeat: 'no-repeat',
  filter: 'drop-shadow(calc(var(--paper-side) * 3px) 4px 0 token(colors.ws.shade))',
  _notReady: { '--ticket': 'token(colors.ws.actionSoft)', '--ticket-edge': 'transparent', '--ticket-dots': 'transparent', color: 'ws.onActionSoft', filter: 'none' },
  '@media (forced-colors: active)': { backgroundImage: 'none', filter: 'none', outline: '1px solid ButtonText', outlineOffset: '-1px' },
}), forcedNotReady);
