import type { ReactNode } from 'react';
import { Link } from '@tanstack/react-router';
import type { LobbySummary } from '@/application/game';
import type { LobbyId } from '@/domain/game';

/** Opens a game; one without a host is claimed instead, until it is finished (ADR-0098). */
export function GameLink({ game, onClaim, className, children }: {
  readonly game: LobbySummary;
  readonly onClaim: (id: LobbyId) => void;
  readonly className: string;
  readonly children: ReactNode;
}) {
  return game.ownerless && game.state !== 'COMPLETED'
    ? <button type="button" className={className} onClick={() => onClaim(game.id)}>{children}</button>
    : <Link to="/lobby/$lobbyId" params={{ lobbyId: game.id }} className={className}>{children}</Link>;
}
