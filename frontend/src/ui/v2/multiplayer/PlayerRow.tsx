import type { ReactNode } from 'react';
import { css, cx } from 'styled-system/css';
import { seatOf, type Player } from '@/domain/game';
import { t } from '@/ui/i18n';
import { PlayerFace } from '@/ui/page/PlayerFace';
import { plainCard } from '@/ui/player/SettingsRow';

export const playerLines = css({ listStyle: 'none', margin: 0, '& > :not(:last-child)': { borderBottom: '1.5px solid token(colors.ws.line)' } });
export const playersList = cx(plainCard, playerLines, css({ padding: '4px 18px' }));
export const playerRow = css({ display: 'flex', alignItems: 'center', gap: '13px', minHeight: '64px', padding: '8px 0' });
export const playerName = css({ display: 'block', fontSize: '16px', fontWeight: 'black', lineHeight: '22px', overflowWrap: 'anywhere' });
export const playerDetail = css({ display: 'block', margin: 0, fontSize: '14px', fontWeight: 'bold', lineHeight: '19px', color: 'ws.textMuted' });
export const rowButton = css({ display: 'flex', alignItems: 'center', justifyContent: 'center', width: '44px', height: '44px', flex: 'none', padding: 0, border: 0, borderRadius: 'wsControlSmall', bg: 'transparent', color: 'ws.text', cursor: 'pointer' });
// Room for a name before what stands beside it: with large text, that goes under it.
const wraps = css({ flexWrap: 'wrap' });
const wordsBeside = css({ flex: '1 1 4em', minWidth: 0 });
const aside = css({ display: 'flex', alignItems: 'center', gap: '13px', marginLeft: 'auto' });
export const hostBadge = css({ flex: 'none', padding: '4px 10px', borderRadius: 'wsTag', bg: 'ws.markerSoft', color: 'ws.onMarkerSoft', boxShadow: 'inset 0 0 0 1.5px token(colors.ws.cellGivenEdge)', fontSize: '13.5px', fontWeight: 'black' });

/** One player of a game, and what can be done about them. */
export function PlayerRow({ player, players, isHost, words, children }: {
  readonly player: Player;
  readonly players: readonly Player[];
  readonly isHost: boolean;
  readonly words: ReactNode;
  readonly children?: ReactNode;
}) {
  return (
    <li className={cx(playerRow, wraps)}>
      <PlayerFace pseudonym={player.pseudonym} seat={seatOf(players, player)} size={40} />
      <span className={wordsBeside}>{words}</span>
      {isHost || children ? (
        <span className={aside}>
          {isHost ? <span className={hostBadge}>{t('v2.multiplayer.host.badge')}</span> : null}
          {children}
        </span>
      ) : null}
    </li>
  );
}
