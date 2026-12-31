import { css, cx } from 'styled-system/css';
const ground = css({ position: 'absolute', bg: 'ws.ground', pointerEvents: 'none' });
/** The ground of a page; it moves with what lies on it. */
export function PageGround({ className }: { readonly className?: string }) { return <div className={cx(ground, className)} data-ground="" aria-hidden="true" />; }
