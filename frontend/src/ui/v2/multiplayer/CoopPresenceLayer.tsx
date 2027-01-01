import { css, cx } from 'styled-system/css';
import type { GameEvent, Unsubscribe } from '@/application/game';
import { seatOf, type Player, type SessionId } from '@/domain/game';
import { useRemotePresences } from '@/ui/components/grid/PresenceOverlay';
import { posKey } from '@/ui/components/grid/playLayout';
import { useBoardGeometry } from '@/ui/components/grid/useBoardGeometry';
import { playerInitial, seatColorVars } from '@/ui/lib/playerColor';

const layer = css({ position: 'absolute', inset: 0, pointerEvents: 'none', zIndex: 2 });
// Between two dark lines, so that a pale seat shows on a pale cell.
const cursor = css({
  position: 'absolute', top: 0, left: 0, borderRadius: 'wsCell', boxShadow: 'inset 0 0 0 1.5px token(colors.ws.onSeat), inset 0 0 0 5px var(--player-color), inset 0 0 0 6px token(colors.ws.onSeat)', _strongContrast: { boxShadow: 'inset 0 0 0 3px token(colors.ws.onSeat), inset 0 0 0 7px var(--player-color), inset 0 0 0 8.5px token(colors.ws.onSeat)' }, '@media (forced-colors: active)': { outline: '3px dashed CanvasText', outlineOffset: '-3px' },
  transition: 'transform token(durations.passage) token(easings.arrive)', animation: 'wsAppear token(durations.geste) linear',
  _motionReduce: { transition: 'none', animation: 'none' },
});
const badge = css({
  position: 'absolute', top: '-7px', right: '-7px', display: 'flex', alignItems: 'center', justifyContent: 'center', minWidth: '1.125em', height: '1.125em', padding: '0 0.1875em', borderRadius: '6px',
  bg: 'var(--player-color)', color: 'var(--player-on)', fontFamily: 'wsUi', fontWeight: 'black', boxShadow: 'inset 0 0 0 1.5px token(colors.ws.onSeat), calc(var(--paper-side) * 1.5px) 2px 0 token(colors.ws.cellShade)', '@media (forced-colors: active)': { outline: '1px solid CanvasText' },
});

// It leaves the ring towards the next letter, half on each side of the edge; the badge keeps the corner.
const heading = css({
  position: 'absolute', width: '34%', height: '34%', overflow: 'visible', fill: 'var(--player-color)', stroke: 'ws.onSeat', strokeWidth: '9', strokeLinejoin: 'round',
  '@media (forced-colors: active)': { fill: 'CanvasText', stroke: 'Canvas' },
});
const towards = {
  across: css({ top: '50%', left: '100%', transform: 'translate(-40%, -50%)' }),
  down: css({ left: '50%', top: '100%', transform: 'translate(-50%, -40%) rotate(90deg)' }),
};

const initial = css({ fontSize: '0.6875em' });

export interface CoopPresenceLayerProps {
  readonly subscribeToRemotePresence: (handler: (event: GameEvent) => void) => Unsubscribe;
  readonly currentSessionId: SessionId;
  readonly playersBySessionId: ReadonlyMap<SessionId, Player>;
  readonly validatedPositions: ReadonlySet<string>;
}

/** Where the other players are: a ring in the colour of their seat, that points the way they write. */
export function CoopPresenceLayer({ subscribeToRemotePresence, currentSessionId, playersBySessionId, validatedPositions }: CoopPresenceLayerProps) {
  const presences = useRemotePresences(subscribeToRemotePresence, currentSessionId);
  const players = [...playersBySessionId.values()];
  const { cell, stride, letters } = useBoardGeometry();
  return (
    <div className={layer} style={letters ? { fontSize: letters } : undefined} aria-hidden="true">
      {presences.map(({ sessionId, position: { row, col }, direction }) => {
        const player = playersBySessionId.get(sessionId);
        // A found letter already has the colour of its finder.
        if (!player || validatedPositions.has(posKey(row, col))) return null;
        return (
          <div key={sessionId} data-cursor="" className={cursor} style={{ ...seatColorVars(seatOf(players, player)), width: cell, height: cell, transform: `translate(${col * stride}px, ${row * stride}px)` }}>
            <svg className={cx(heading, towards[direction])} data-heading={direction} viewBox="0 0 60 60"><path d="M8 3 48 30 8 57" /></svg>
            <span className={badge}><span className={initial}>{playerInitial(player.pseudonym)}</span></span>
          </div>
        );
      })}
    </div>
  );
}
