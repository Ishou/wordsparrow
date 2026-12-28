import type { CSSProperties } from 'react';
import { css } from 'styled-system/css';
import { playerInitial } from '@/ui/lib/playerColor';

const disc = css({ display: 'flex', alignItems: 'center', justifyContent: 'center', flex: 'none', borderRadius: '50%', color: 'ws.onSeat', fontFamily: 'wsDisplay', fontWeight: 'semibold' });

/** A player's initial on the colour of their seat (ADR-0129 §7). Decoration: the name stands beside it. */
export function PlayerFace({ pseudonym, seat, size }: { readonly pseudonym: string; readonly seat: number; readonly size: number | string }) {
  return <span className={disc} style={{ background: `var(--colors-ws-seat${seat % 8})`, width: size, height: size, fontSize: typeof size === 'number' ? Math.round(size * 0.47) : `calc(${size} * 0.47)` } as CSSProperties} aria-hidden="true">{playerInitial(pseudonym)}</span>;
}
