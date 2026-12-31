import { css } from 'styled-system/css';
import type { GameEvent, Unsubscribe } from '@/application/game';
import { seatOf, type Player, type SessionId } from '@/domain/game';
import { useRemotePresences } from '@/ui/components/grid/PresenceOverlay';
import { posKey } from '@/ui/components/grid/playLayout';
import { useBoardGeometry } from '@/ui/components/grid/useBoardGeometry';
import { playerInitial, seatColorVars } from '@/ui/lib/playerColor';

const layer = css({ position: 'absolute', inset: 0, pointerEvents: 'none', zIndex: 2 });
const cursor = css({
  position: 'absolute', top: 0, left: 0, borderRadius: 'wsCell', boxShadow: 'inset 0 0 0 3px var(--player-color)',
  transition: 'transform token(durations.passage) token(easings.arrive)', animation: 'wsAppear token(durations.geste) linear',
  _motionReduce: { transition: 'none', animation: 'none' },
});
const badge = css({
  position: 'absolute', top: '-7px', right: '-7px', display: 'flex', alignItems: 'center', justifyContent: 'center', minWidth: '1.125em', height: '1.125em', padding: '0 0.1875em', borderRadius: 'wsPill',
  bg: 'var(--player-color)', color: 'var(--player-on)', fontFamily: 'wsUi', fontWeight: 'black', boxShadow: '0 1px 3px rgba(20,64,47,0.3)',
});

const initial = css({ fontSize: '0.6875em' });

export interface CoopPresenceLayerProps {
  readonly subscribeToRemotePresence: (handler: (event: GameEvent) => void) => Unsubscribe;
  readonly currentSessionId: SessionId;
  readonly playersBySessionId: ReadonlyMap<SessionId, Player>;
  readonly validatedPositions: ReadonlySet<string>;
}

/** Where the other players are: a ring that goes from cell to cell, in the colour of their seat. */
export function CoopPresenceLayer({ subscribeToRemotePresence, currentSessionId, playersBySessionId, validatedPositions }: CoopPresenceLayerProps) {
  const presences = useRemotePresences(subscribeToRemotePresence, currentSessionId);
  const players = [...playersBySessionId.values()];
  const { cell, stride, letters } = useBoardGeometry();
  return (
    <div className={layer} style={letters ? { fontSize: letters } : undefined} aria-hidden="true">
      {presences.map(({ sessionId, position: { row, col } }) => {
        const player = playersBySessionId.get(sessionId);
        // A found letter already has the colour of its finder.
        if (!player || validatedPositions.has(posKey(row, col))) return null;
        return (
          <div key={sessionId} data-cursor="" className={cursor} style={{ ...seatColorVars(seatOf(players, player)), width: cell, height: cell, transform: `translate(${col * stride}px, ${row * stride}px)` }}>
            <span className={badge}><span className={initial}>{playerInitial(player.pseudonym)}</span></span>
          </div>
        );
      })}
    </div>
  );
}
