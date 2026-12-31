import type { CSSProperties } from 'react';
import { css, cx } from 'styled-system/css';
import { playerInitial } from '@/ui/lib/playerColor';

const disc = css({ boxSizing: 'border-box', display: 'flex', alignItems: 'center', justifyContent: 'center', flex: 'none', borderRadius: '50%', fontFamily: 'wsDisplay', fontWeight: 'semibold' });
const seated = css({ color: 'ws.onSeat' });
const away = css({ border: '2px dashed token(colors.ws.textMuted)', bg: 'ws.surface', color: 'ws.text' });

/** A player's initial on the colour of their seat (ADR-0129 §7). Decoration: the name stands beside it; the colour alone until it is known. */
export function PlayerFace({ pseudonym, seat, size, offline = false }: { readonly pseudonym?: string; readonly seat: number; readonly size: number | string; readonly offline?: boolean }) {
  return <span className={cx(disc, offline ? away : seated)} style={{ ...(offline ? {} : { background: `var(--colors-ws-seat${seat % 8})` }), width: size, height: size, fontSize: typeof size === 'number' ? Math.round(size * 0.47) : `calc(${size} * 0.47)` } as CSSProperties} aria-hidden="true">{pseudonym === undefined ? null : playerInitial(pseudonym)}</span>;
}
