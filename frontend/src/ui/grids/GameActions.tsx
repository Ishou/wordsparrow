import { useRef, useState } from 'react';
import { Menu } from '@ark-ui/react/menu';
import { Portal } from '@ark-ui/react/portal';
import { DotsThree, ShareNetwork, SignOut, Trash } from '@phosphor-icons/react';
import { css, cx } from 'styled-system/css';
import type { LobbySummary } from '@/application/game';
import type { LobbyId } from '@/domain/game';
import { useToast } from '@/ui/components/primitives';
import { focusable } from '@/ui/home/homeStyles';
import { t } from '@/ui/i18n';
import { shareOrCopyInviteUrl } from '@/ui/lib/shareInvite';
import { LeaveSheet } from './LeaveSheet';

const dots = css({ display: 'flex', alignItems: 'center', justifyContent: 'center', width: '44px', height: '44px', flex: 'none', marginRight: '-12px', padding: 0, border: 0, borderRadius: '50%', bg: 'transparent', color: 'ws.text', cursor: 'pointer' });
// zag copies the z-index of the content to its positioner.
const menu = css({ zIndex: 900, minWidth: '176px', padding: '6px', borderRadius: '18px', bg: 'ws.surface', color: 'ws.text', boxShadow: '0 12px 32px -8px rgba(20,40,34,0.45)', fontFamily: 'wsUi', outline: 'none' });
const choice = css({ display: 'flex', alignItems: 'center', gap: '12px', minHeight: '46px', padding: '0 14px', borderRadius: '13px', fontSize: '16px', fontWeight: 'black', cursor: 'pointer', '&[data-highlighted]': { bg: 'ws.surfaceSoft' } });

/** Invite to a game or leave it; the server deletes a game its last player leaves. */
export function GameActions({ game, name, onLeave }: { readonly game: LobbySummary; readonly name: string; readonly onLeave: (id: LobbyId) => Promise<void> }) {
  const [leaving, setLeaving] = useState(false);
  const trigger = useRef<HTMLButtonElement>(null);
  const { show: showToast } = useToast();
  const alone = game.playerCount <= 1;
  const LeaveIcon = alone ? Trash : SignOut;
  const invite = () => {
    shareOrCopyInviteUrl(`${window.location.origin}/join/${game.code}`).then(
      (result) => {
        if (result === 'copied') showToast({ text: t('grids.games.copied'), tone: 'info' });
      },
      () => showToast({ text: t('grids.games.copyFailed'), tone: 'error' }),
    );
  };
  return (
    <>
      <Menu.Root positioning={{ placement: 'bottom-end', gutter: 2 }} lazyMount unmountOnExit>
        <Menu.Trigger ref={trigger} className={cx(dots, focusable)} aria-label={t('grids.games.actions', { name })}><DotsThree size={26} weight="bold" aria-hidden="true" /></Menu.Trigger>
        <Portal>
          <Menu.Positioner>
            <Menu.Content className={menu}>
              {game.state === 'COMPLETED' ? null : <Menu.Item value="invite" className={choice} onSelect={invite}><ShareNetwork size={20} weight="bold" aria-hidden="true" />{t('grids.games.invite')}</Menu.Item>}
              <Menu.Item value="leave" className={choice} onSelect={() => setLeaving(true)}><LeaveIcon size={20} weight="bold" aria-hidden="true" />{t(alone ? 'lobby.leave.confirm.delete' : 'lobby.leave.confirm.leave')}</Menu.Item>
            </Menu.Content>
          </Menu.Positioner>
        </Portal>
      </Menu.Root>
      <LeaveSheet open={leaving} alone={alone} opener={trigger} onClose={() => setLeaving(false)} onConfirm={() => onLeave(game.id)} />
    </>
  );
}
