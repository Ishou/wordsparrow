import { useCallback, useRef, useState, type ReactNode } from 'react';
import { UserMinus } from '@phosphor-icons/react';
import { MAX_PLAYERS, type Player, type PlayerId } from '@/domain/game';
import { useLastCell } from '@/ui/components/grid/useLastCell';
import { t } from '@/ui/i18n';
import { Sheet } from '@/ui/page/Sheet';
import type { GameAction } from '@/ui/play/GameMenu';
import { PlayerRow, playerDetail, playerLines, playerName } from './PlayerRow';
import { RemoveButton, RemovePlayerSheet } from './RemovePlayer';

/** During a game, its players for the host, who may remove one. */
export function usePlayersSheet({ players, currentPlayerId, hasFoundWords, onRemove }: {
  readonly players: readonly Player[];
  readonly currentPlayerId: PlayerId;
  readonly hasFoundWords: (playerId: PlayerId) => boolean;
  /** Given to the host alone. */
  readonly onRemove?: (playerId: PlayerId) => void;
}): { readonly actions: readonly GameAction[]; readonly sheets: ReactNode } {
  const [open, setOpen] = useState(false);
  const [removing, setRemoving] = useState<Player | null>(null);
  const chosen = useRef<Player | null>(null);
  const lastCell = useLastCell();
  const stop = useCallback(() => setRemoving(null), []);
  // Or they would come back by themselves with the role.
  if (!onRemove && open) setOpen(false);
  if (!onRemove && removing) setRemoving(null);
  if (!onRemove) return { actions: [], sheets: null };
  const askAbout = (player: Player) => {
    chosen.current = player;
    setOpen(false);
  };
  const afterList = () => {
    setRemoving(chosen.current);
    chosen.current = null;
  };
  return {
    actions: players.length > 1 ? [{ icon: UserMinus, label: t('v2.multiplayer.remove.menu'), withInvite: true, onClick: () => { chosen.current = null; setOpen(true); } }] : [],
    sheets: (
      <>
        <Sheet open={open} onClose={() => setOpen(false)} onClosed={afterList} finalFocusEl={lastCell} title={t('lobby.waitingRoom.playersHeading', { current: players.length, max: MAX_PLAYERS })}>
          <ul className={playerLines}>
            {players.map((p) => {
              const isSelf = p.playerId === currentPlayerId;
              return (
                <PlayerRow key={p.playerId} player={p} players={players} isHost={isSelf} words={
                  <>
                    <span className={playerName}>{p.pseudonym}</span>
                    {isSelf ? <span className={playerDetail}>{t('v2.multiplayer.salon.you')}</span> : null}
                  </>
                }>
                  {isSelf ? null : <RemoveButton player={p} onClick={() => askAbout(p)} />}
                </PlayerRow>
              );
            })}
          </ul>
        </Sheet>
        <RemovePlayerSheet player={removing} players={players} hasFoundWords={removing !== null && hasFoundWords(removing.playerId)} onClose={stop} onConfirm={onRemove} finalFocusEl={lastCell} />
      </>
    ),
  };
}
