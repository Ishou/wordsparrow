import type { CSSProperties } from 'react';
import { css, cx } from 'styled-system/css';
import { playerInitial } from '@/ui/lib/playerColor';

const tile = css({ boxSizing: 'border-box', display: 'flex', alignItems: 'center', justifyContent: 'center', flex: 'none', borderRadius: '28%', fontFamily: 'wsDisplay', fontWeight: 'semibold' });
const seated = css({ color: 'ws.onSeat', boxShadow: 'inset 0 0 0 1.5px color-mix(in srgb, token(colors.ws.onSeat) 73%, var(--seat)), calc(var(--paper-side) * 1.5px) 2px 0 token(colors.ws.shade)', '@media (forced-colors: active)': { outline: '1px solid CanvasText', outlineOffset: '-1px' } });
const away = css({ border: '2px dashed token(colors.ws.controlLine)', bg: 'ws.surface', color: 'ws.text' });

/** A player's initial on the colour of their seat (ADR-0129 §7). Decoration: the name stands beside it; the colour alone until it is known. */
export function PlayerFace({ pseudonym, seat, size, offline = false }: { readonly pseudonym?: string; readonly seat: number; readonly size: number | string; readonly offline?: boolean }) {
  return <span className={cx(tile, offline ? away : seated)} style={{ ...(offline ? {} : { '--seat': `var(--colors-ws-seat${seat % 8})`, background: 'var(--seat)' }), width: size, height: size, fontSize: typeof size === 'number' ? Math.round(size * 0.47) : `calc(${size} * 0.47)` } as CSSProperties} aria-hidden="true">{pseudonym === undefined ? null : playerInitial(pseudonym)}</span>;
}
