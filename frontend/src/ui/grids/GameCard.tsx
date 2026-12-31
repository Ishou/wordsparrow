import type { ReactNode } from 'react';
import { css, cx } from 'styled-system/css';
import type { LobbySummary } from '@/application/game';
import type { LobbyId } from '@/domain/game';
import { focusable } from '@/ui/home/homeStyles';
import { Crowd } from '@/ui/resume/Crowd';
import { GameLink } from '@/ui/resume/GameLink';
import { CardFace } from './CardFace';
import { GameActions } from './GameActions';
import { gameDetail, gameName } from './gamesModel';

const card = css({ '--beside': '4px', display: 'flex', alignItems: 'center', gap: '4px', minWidth: 0, borderRadius: 'wsCardSmall', bg: 'ws.surface', boxShadow: 'wsCard', paddingRight: '18px', lg: { minHeight: '99px', borderRadius: 'wsCard' } });
const link = css({ '--veil': 'token(colors.ws.action)', flex: 1, minWidth: 0, alignSelf: 'stretch', display: 'flex', alignItems: 'center', gap: '14px', padding: '12px 0 12px 14px', border: 0, borderRadius: 'inherit', bg: 'transparent', color: 'ws.text', fontFamily: 'wsUi', textAlign: 'left', textDecoration: 'none', cursor: 'pointer', lg: { padding: '18px 0 18px 20px' } });

/** A multiplayer game as a card as large as a grid's, with a menu to invite or leave. */
export function GameCard({ game, now, onClaim, onLeave }: {
  readonly game: LobbySummary;
  readonly now: Date;
  readonly onClaim: (id: LobbyId) => void;
  readonly onLeave: (id: LobbyId) => Promise<void>;
}): ReactNode {
  return (
    <div className={card}>
      <GameLink game={game} onClaim={onClaim} className={cx(link, focusable)}>
        <CardFace picture={<Crowd game={game} size={53} />} name={gameName(game)} detail={gameDetail(game, now)} />
      </GameLink>
      <GameActions game={game} name={gameName(game)} onLeave={onLeave} />
    </div>
  );
}
