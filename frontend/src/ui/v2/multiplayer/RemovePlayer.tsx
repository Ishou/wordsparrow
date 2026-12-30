import { useEffect, type MouseEventHandler } from 'react';
import { UserMinus } from '@phosphor-icons/react';
import { css, cx } from 'styled-system/css';
import type { Player, PlayerId } from '@/domain/game';
import { focusable, sinks } from '@/ui/home/homeStyles';
import { t } from '@/ui/i18n';
import { button, danger, quiet } from '@/ui/page/pageStyles';
import { Sheet, type SheetProps } from '@/ui/page/Sheet';
import { rowButton } from './PlayerRow';

const longName = css({ overflowWrap: 'anywhere' });

export function RemoveButton({ player, onClick }: { readonly player: Player; readonly onClick: MouseEventHandler<HTMLButtonElement> }) {
  return (
    <button type="button" className={cx(rowButton, focusable, sinks)} aria-label={t('v2.multiplayer.remove.action', { name: player.pseudonym })} onClick={onClick}>
      <UserMinus size={22} weight="bold" aria-hidden="true" />
    </button>
  );
}

/** Asks the host before a player loses their seat (ADR-0029). */
export function RemovePlayerSheet({ player, players, hasFoundWords = false, onClose, onConfirm, finalFocusEl }: Pick<SheetProps, 'onClose' | 'finalFocusEl'> & {
  /** Closed without one. */
  readonly player: Player | null;
  readonly players: readonly Player[];
  readonly hasFoundWords?: boolean;
  readonly onConfirm: (playerId: PlayerId) => void;
}) {
  const alreadyGone = player !== null && !players.some((p) => p.playerId === player.playerId);
  useEffect(() => { if (alreadyGone) onClose(); }, [alreadyGone, onClose]);
  const name = player?.pseudonym ?? '';
  const confirm = () => {
    if (player) onConfirm(player.playerId);
    onClose();
  };
  return (
    <Sheet open={player !== null} onClose={onClose} finalFocusEl={finalFocusEl} role="alertdialog" title={t('v2.multiplayer.remove.title', { name })}
      description={[t('v2.multiplayer.remove.text'), hasFoundWords ? t('v2.multiplayer.remove.wordsStay') : null].filter(Boolean).join(' ')}>
      <button type="button" className={cx(button, danger, longName)} onClick={confirm}>{t('v2.multiplayer.remove.confirm', { name })}</button>
      <button type="button" className={cx(button, quiet)} onClick={onClose}>{t('common.cancel')}</button>
    </Sheet>
  );
}
