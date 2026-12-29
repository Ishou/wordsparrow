import { useEffect, useRef } from 'react';
import { css, cx } from 'styled-system/css';
import { seatOf, type Player, type PlayerId, type SessionId } from '@/domain/game';
import { t } from '@/ui/i18n';
import { play } from '@/ui/lib/motion';
import { useIsDesktop } from '@/ui/lib/useIsDesktop';
import { PlayerFace } from '@/ui/page/PlayerFace';

// ADR-0072 compact co-op roster: dumb — takes the player list + derived presence sets, renders an avatar + status dot per peer.

const strip = css({ display: 'flex', alignItems: 'center' });
const pills = css({ gap: '6px' });
const crowdStrip = css({ bg: 'ws.glass', backdropFilter: 'blur(10px)', borderRadius: '999px', marginInline: '-14px', padding: '4px 2px', boxShadow: '0 2px 12px rgba(33,75,64,0.14)' });
const chip = css({ minWidth: 0, display: 'inline-flex', alignItems: 'center' });
const pill = css({ gap: '6px', bg: 'ws.glass', backdropFilter: 'blur(10px)', border: '0.5px solid token(colors.ws.glassBorder)', borderRadius: '999px', padding: '3px 9px 3px 3px', boxShadow: '0 2px 12px rgba(33,75,64,0.14)' });
const crowdChip = css({ flex: 1, justifyContent: 'center', position: 'relative', gap: '1px' });
const crowdDot = css({ position: 'absolute', left: 'calc(50% - 3px)', bottom: 0, boxShadow: '0 0 0 1.5px token(colors.ws.surface)' });
// On a phone they share the header's row: face and score side by side, or one under the other when there are many or the screen is narrow.
const headerStrip = css({ gap: '6px' });
const headerCrowd = css({ gap: '2px' });
const stacked = { flexDirection: 'column', gap: 0, height: '44px', padding: 0, bg: 'transparent' } as const;
const headerPill = css({ position: 'relative', gap: '5px', height: '32px', padding: '0 9px 0 3px', borderRadius: '16px', bg: 'color-mix(in srgb, token(colors.ws.surface) 72%, transparent)', _dark: { bg: 'color-mix(in srgb, token(colors.ws.text) 18%, transparent)' }, color: 'ws.text', '@media (max-width: 359px)': { ...stacked, _dark: { bg: 'transparent' } } });
const headerStack = css({ ...stacked, position: 'relative', justifyContent: 'center' });
const headerScore = css({ flex: 'none', fontFamily: 'wsUi', fontSize: '14px', fontWeight: 'black', lineHeight: '18px', fontVariantNumeric: 'tabular-nums' });
const headerStackScore = css({ flex: 'none', fontFamily: 'wsUi', fontSize: '12px', fontWeight: 'black', lineHeight: '14px', fontVariantNumeric: 'tabular-nums', '@media (max-width: 359px)': { fontSize: '11px' } });
// On the corner of the face, whose size gives the place.
const headerDot = css({ position: 'absolute', left: '22px', top: '21px', boxShadow: '0 0 0 1.5px token(colors.ws.surface)', '@media (max-width: 359px)': { left: 'calc(50% + 5px)' } });
const headerStackDot = css({ position: 'absolute', left: 'calc(50% + 4px)', top: '20px', boxShadow: '0 0 0 1.5px token(colors.ws.surface)' });
const name = css({ minWidth: 0, fontFamily: 'wsUi', fontSize: '12.5px', fontWeight: 'bold', color: 'ws.jadeInk', maxWidth: '88px', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' });
const crowdName = css({ srOnly: true });
const dot = css({
  flex: 'none',
  width: '7px',
  height: '7px',
  borderRadius: '50%',
});
const dotConnected = css({ background: 'ws.statusOnline' });
const dotTyping = css({ background: 'ws.sakuraDark' });
const dotIdle = css({ background: 'ws.statusIdle' });
const dotLost = css({ background: 'ws.statusLost' });
const count = css({
  flex: 'none',
  fontFamily: 'wsMono',
  fontSize: '11.5px',
  fontWeight: 'black',
  fontVariantNumeric: 'tabular-nums',
  color: 'ws.jadeInk',
  opacity: 0.75,
  minWidth: '12px',
  textAlign: 'center',
});

export interface PlayerStripProps {
  readonly players: ReadonlyArray<Player>;
  // ADR-0066 (e): identity/score/"you"/colour key on `playerId`; presence sets stay per-`sessionId` (transport).
  readonly currentPlayerId: PlayerId;
  readonly typingSessionIds: ReadonlySet<SessionId>;
  readonly idleSessionIds: ReadonlySet<SessionId>;
  readonly disconnectingSessionIds: ReadonlySet<SessionId>;
  readonly scoresByPlayerId?: ReadonlyMap<PlayerId, number>;
}

function statusFor(
  sessionId: SessionId,
  typing: ReadonlySet<SessionId>,
  idle: ReadonlySet<SessionId>,
  lost: ReadonlySet<SessionId>,
): { cls: string; label: string } {
  if (lost.has(sessionId)) return { cls: dotLost, label: t('lobby.playerList.aria.disconnected') };
  if (typing.has(sessionId)) return { cls: dotTyping, label: t('v2.multiplayer.presence.typing') };
  if (idle.has(sessionId)) return { cls: dotIdle, label: t('lobby.playerList.aria.idle') };
  return { cls: dotConnected, label: t('v2.multiplayer.presence.online') };
}

const number = css({ display: 'inline-block' });

function Score({ value }: { readonly value: number }) {
  const ref = useRef<HTMLSpanElement>(null);
  const shown = useRef(value);
  useEffect(() => {
    if (value > shown.current) play(ref.current, 'score', [{ transform: 'scale(1.45)' }, { transform: 'none' }], { duration: 'passage' });
    shown.current = value;
  }, [value]);
  return <span ref={ref} className={number} aria-hidden="true">{value}</span>;
}

export function PlayerStrip({
  players,
  currentPlayerId,
  typingSessionIds,
  idleSessionIds,
  disconnectingSessionIds,
  scoresByPlayerId,
}: PlayerStripProps) {
  const crowd = players.length > 3;
  const isDesktop = useIsDesktop();
  const look = isDesktop
    ? { list: crowd ? crowdStrip : pills, item: crowd ? crowdChip : pill, face: crowd ? 22 : 24, name: crowd ? crowdName : name, score: count, dot: crowd && crowdDot }
    : { list: crowd ? headerCrowd : headerStrip, item: crowd ? headerStack : headerPill, face: crowd ? 'clamp(18px, 6vw, 24px)' : 26, name: crowdName, score: crowd ? headerStackScore : headerScore, dot: crowd ? headerStackDot : headerDot };
  return (
    <ul className={cx(strip, look.list)} aria-label={t('v2.multiplayer.presence.aria.players')}>
      {players.map((p) => {
        const isSelf = p.playerId === currentPlayerId;
        // Self always reads "en ligne" — peer presence sets exclude the local session.
        const status = isSelf
          ? { cls: dotConnected, label: t('v2.multiplayer.presence.online') }
          : statusFor(p.sessionId, typingSessionIds, idleSessionIds, disconnectingSessionIds);
        const score = scoresByPlayerId?.get(p.playerId) ?? 0;
        return (
          <li key={p.playerId} className={cx(chip, look.item)}>
            <PlayerFace seat={seatOf(players, p)} pseudonym={p.pseudonym} size={look.face} />
            <span className={look.name}>{isSelf ? t('v2.multiplayer.salon.you') : p.pseudonym}</span>
            <span
              className={look.score}
              role="img"
              aria-label={t('v2.multiplayer.presence.aria.score', { name: p.pseudonym, count: score })}
            >
              <Score value={score} />
            </span>
            <span
              className={cx(dot, status.cls, look.dot)}
              role="img"
              aria-label={t('v2.multiplayer.presence.aria.status', { name: p.pseudonym, status: status.label })}
            />
          </li>
        );
      })}
    </ul>
  );
}
