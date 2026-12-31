import type { ReactNode } from 'react';
import { css, cx } from 'styled-system/css';
import { PageGround } from './PageGround';

/** For what lies on the dark ground outside any card; a card takes its own words and ring back. */
export const groundWords = css({ '--ring': 'token(colors.ws.groundFocus)', color: 'ws.groundText' });
// No stacking of its own: the hills of the ground stay behind the words above it too. Its own colour, for those who read it without seeing what lies behind.
const holder = css({ position: 'relative', bg: 'ws.ground' });
// From edge to edge, and down past the end of the page, which cuts it.
export const groundPlace = css({ zIndex: -1, left: '50%', width: '100vw', transform: 'translateX(-50%)', top: '-26px', bottom: '-100vh' });

/** From here down, the page lies on the ground under its strip of sky. */
export function Ground({ className, children }: { readonly className?: string; readonly children: ReactNode }) {
  return <div className={cx(holder, groundWords, className)}><PageGround className={groundPlace} />{children}</div>;
}
