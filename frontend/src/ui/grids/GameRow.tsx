import type { CSSProperties, ReactNode } from 'react';
import { Link } from '@tanstack/react-router';
import { CaretRight, UsersThree } from '@phosphor-icons/react';
import { css, cx } from 'styled-system/css';
import type { LobbySummary } from '@/application/game';
import type { LobbyId } from '@/domain/game';
import { focusable } from '@/ui/home/homeStyles';
import { gameDetail, gameName } from './gamesModel';

export const gameList = css({ listStyle: 'none', margin: 0, padding: 0 });
const item = css({ display: 'flex', alignItems: 'center', gap: '4px', '&:not(:last-child)': { borderBottom: '1px solid token(colors.ws.line)' } });
const row = css({ '--veil-inset': '3px -2px 3px -10px', '--veil': 'token(colors.ws.action)', flex: 1, minWidth: 0, display: 'flex', alignItems: 'center', gap: '12px', padding: '11px 0', border: 0, borderRadius: '12px', bg: 'transparent', color: 'ws.text', fontFamily: 'wsUi', textAlign: 'left', textDecoration: 'none', cursor: 'pointer' });
const words = css({ flex: 1, minWidth: 0 });
const name = css({ display: 'block', fontSize: '15px', fontWeight: 'black', lineHeight: '20px', overflowWrap: 'anywhere' });
const detail = css({ display: 'block', fontSize: '13px', fontWeight: 'bold', lineHeight: '18px', color: 'ws.textMuted' });
const caret = css({ flex: 'none' });
const faces = css({ display: 'flex', flex: 'none' });
const face = css({ display: 'flex', alignItems: 'center', justifyContent: 'center', width: '34px', height: '34px', borderRadius: '50%', boxShadow: '0 0 0 2px token(colors.ws.surface)', color: 'ws.onSeat', fontFamily: 'wsDisplay', fontSize: '16px', fontWeight: 'semibold', '&:not(:first-child)': { marginLeft: '-7px' } });
const unknownFace = css({ bg: 'ws.modeMulti', color: 'white' });

const FACES = 3;

function Faces({ game }: { readonly game: LobbySummary }) {
  if (!game.players?.length) return <span className={faces} aria-hidden="true"><span className={cx(face, unknownFace)}><UsersThree size={19} weight="fill" /></span></span>;
  // The colour goes with the seat; the player comes first in their own list.
  const seats = game.players.map((player, seat) => ({ ...player, seat })).sort((a, b) => Number(b.self) - Number(a.self));
  return (
    <span className={faces} aria-hidden="true">
      {seats.slice(0, seats.length > 4 ? FACES : 4).map(({ pseudonym, seat }) => (
        <span key={seat} className={face} style={{ background: `var(--colors-ws-seat${seat % 8})` } as CSSProperties}>{[...pseudonym][0]?.toUpperCase()}</span>
      ))}
    </span>
  );
}

/** One multiplayer game; a game without a host is claimed instead of opened (ADR-0098). */
export function GameRow({ game, now, onClaim, actions }: {
  readonly game: LobbySummary;
  readonly now: Date;
  readonly onClaim: (id: LobbyId) => void;
  /** Takes the place of the arrow at the end of the row. */
  readonly actions?: ReactNode;
}) {
  const face = (
    <>
      <Faces game={game} />
      <span className={words}><span className={name}>{gameName(game)}</span>{' '}<span className={detail}>{gameDetail(game, now)}</span></span>
      {actions ? null : <CaretRight className={caret} size={16} weight="bold" aria-hidden="true" />}
    </>
  );
  return (
    <li className={item}>
      {game.ownerless && game.state !== 'COMPLETED' ? (
        <button type="button" className={cx(row, focusable)} onClick={() => onClaim(game.id)}>{face}</button>
      ) : (
        <Link to="/lobby/$lobbyId" params={{ lobbyId: game.id }} className={cx(row, focusable)}>{face}</Link>
      )}
      {actions}
    </li>
  );
}
