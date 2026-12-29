import { css } from 'styled-system/css';
import type { GameEvent, Unsubscribe } from '@/application/game';
import { seatOf, type Player, type SessionId } from '@/domain/game';
import { useRemotePresences } from '@/ui/components/grid/PresenceOverlay';
import { posKey } from '@/ui/components/grid/playLayout';
import { playerInitial, seatColorVars } from '@/ui/lib/playerColor';

const layer = css({ position: 'absolute', inset: 0, pointerEvents: 'none', zIndex: 2 });
const cursor = css({
  position: 'absolute', top: 0, left: 0, borderRadius: '8px', boxShadow: 'inset 0 0 0 3px var(--player-color)',
  transition: 'transform token(durations.passage) token(easings.arrive)', animation: 'wsAppear token(durations.geste) linear',
  _motionReduce: { transition: 'none', animation: 'none' },
});
const badge = css({
  position: 'absolute', top: '-7px', right: '-7px', display: 'flex', alignItems: 'center', justifyContent: 'center', minWidth: '18px', height: '18px', paddingInline: '3px', borderRadius: '999px',
  bg: 'var(--player-color)', color: 'var(--player-on)', fontFamily: 'wsUi', fontSize: '11px', fontWeight: 'black', boxShadow: '0 1px 3px rgba(33,75,64,0.3)',
});

export interface CoopPresenceLayerProps {
  readonly subscribeToRemotePresence: (handler: (event: GameEvent) => void) => Unsubscribe;
  readonly currentSessionId: SessionId;
  readonly playersBySessionId: ReadonlyMap<SessionId, Player>;
  readonly validatedPositions: ReadonlySet<string>;
  // Fixed board geometry (px) shared with the LiveCoopScreen board grid.
  readonly cellSize: number;
  readonly gap: number;
}

/** Where the other players are: a ring that goes from cell to cell, in the colour of their seat. */
export function CoopPresenceLayer({ subscribeToRemotePresence, currentSessionId, playersBySessionId, validatedPositions, cellSize, gap }: CoopPresenceLayerProps) {
  const presences = useRemotePresences(subscribeToRemotePresence, currentSessionId);
  const players = [...playersBySessionId.values()];
  const stride = cellSize + gap;
  return (
    <div className={layer} aria-hidden="true">
      {presences.map(({ sessionId, position: { row, col } }) => {
        const player = playersBySessionId.get(sessionId);
        // A found letter already has the colour of its finder.
        if (!player || validatedPositions.has(posKey(row, col))) return null;
        return (
          <div key={sessionId} data-cursor="" className={cursor} style={{ ...seatColorVars(seatOf(players, player)), width: cellSize, height: cellSize, transform: `translate(${col * stride}px, ${row * stride}px)` }}>
            <span className={badge}>{playerInitial(player.pseudonym)}</span>
          </div>
        );
      })}
    </div>
  );
}
