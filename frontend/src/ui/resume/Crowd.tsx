import { UsersThree } from '@phosphor-icons/react';
import { css } from 'styled-system/css';
import type { ListedGame } from '@/ui/grids/gamesModel';
import { PlayerFace } from '@/ui/page/PlayerFace';
import { crowdPlaces, SEATS } from './crowdPlaces';

const square = css({ position: 'relative', display: 'block', flex: 'none' });
const place = css({ position: 'absolute' });
const unknown = css({ display: 'flex', alignItems: 'center', justifyContent: 'center', flex: 'none', borderRadius: '28%', bg: 'ws.modeMulti', color: 'white', boxShadow: 'calc(var(--paper-side) * 1.5px) 2px 0 token(colors.ws.shade)' });

/** Everybody in the game, in a square the size of a small grid. Decoration: the names stand beside it. */
export function Crowd({ game, size }: { readonly game: ListedGame; readonly size: number }) {
  if (!game.players?.length) return <span className={unknown} style={{ width: size, height: size }} aria-hidden="true"><UsersThree size={Math.round(size * 0.55)} weight="fill" /></span>;
  // The colour goes with the seat; the player comes first in their own list.
  const faces = game.players.map((player, index) => ({ ...player, seat: player.seat ?? index })).sort((a, b) => Number(b.self) - Number(a.self)).slice(0, SEATS);
  const { side, places } = crowdPlaces(faces.length);
  return (
    <span className={square} style={{ width: size, height: size }} aria-hidden="true">
      {faces.map(({ pseudonym, seat }, i) => (
        <span key={seat} className={place} style={{ left: places[i].x * size, top: places[i].y * size }}><PlayerFace pseudonym={pseudonym} seat={seat} size={side * size} /></span>
      ))}
    </span>
  );
}
