import { useEffect, useMemo, useRef } from 'react';
import { css, cx } from 'styled-system/css';
import type { Puzzle } from '@/domain';
import { seatOf, type LockedCell, type Player, type PlayerId, type SessionId } from '@/domain/game';
import { tallyValidatedLetters } from '@/application/game';
import { posKey } from '@/ui/components/grid/playLayout';
import { playTime } from '@/ui/home/homeText';
import { t } from '@/ui/i18n';
import { GridPicture } from '@/ui/page/GridPicture';
import { button, onSky, primary } from '@/ui/page/pageStyles';
import { PlayerFace } from '@/ui/page/PlayerFace';
import { ResultLayout, ResultLine } from '@/ui/page/ResultLayout';
import { SkyPage } from '@/ui/page/SkyPage';
import { ClaimButton } from './ClaimButton';
import { hostStarts } from './hostStarts';
import { count, crowded, list, mainAction, name, noHost, others, row } from './resultStyles';

const hostBadge = css({ flex: 'none', padding: '4px 10px', borderRadius: '9px', bg: 'ws.markerSoft', color: 'ws.onMarkerSoft', fontSize: '13.5px', fontWeight: 'black' });

export interface ResultatsScreenProps {
  // Null when the server gave no usable time.
  readonly durationMs: number | null;
  readonly puzzle: Puzzle | null;
  readonly entries: ReadonlyArray<{ readonly row: number; readonly column: number; readonly letter: string }>;
  readonly players: ReadonlyArray<Player>;
  readonly currentPlayerId: PlayerId;
  readonly ownerSessionId: SessionId;
  readonly lockedPositions: ReadonlyArray<LockedCell>;
  // ADR-0113: cosmetic countdown to the server-driven auto-restart; the server is the timer authority.
  readonly secondsUntilRematch: number | null;
  readonly isHost: boolean;
  readonly onRematchNow: () => void;
  readonly onCancelRematch: () => void;
  /** Given while the game has no host and this player may become it. */
  readonly onClaim?: () => Promise<void>;
  readonly onHome: () => void;
}

/** The end of a shared game: the grid in everyone's colours and the letters each one found (ADR-0102). */
export function ResultatsScreen({ durationMs, puzzle, entries, players, currentPlayerId, ownerSessionId, lockedPositions, secondsUntilRematch, isHost, onRematchNow, onCancelRematch, onClaim, onHome }: ResultatsScreenProps) {
  // ADR-0066 (e): score is account-scoped — tally + lookup key on `playerId`.
  const scores = useMemo(() => tallyValidatedLetters(lockedPositions), [lockedPositions]);
  const lettersOf = (p: Player) => scores.get(p.playerId) ?? 0;
  const ranked = [...players].sort((x, y) => lettersOf(y) - lettersOf(x) || seatOf(players, x) - seatOf(players, y));
  const seatAt = useMemo(() => {
    const seats = new Map(players.map((p) => [p.playerId, seatOf(players, p)]));
    return new Map(lockedPositions.flatMap(({ row, column, lockedBy }) => {
      const seat = seats.get(lockedBy);
      return seat === undefined ? [] : [[posKey(row, column), seat] as const];
    }));
  }, [lockedPositions, players]);
  const title = useRef<HTMLHeadingElement>(null);
  const claimable = onClaim !== undefined;
  const wasClaimable = useRef(claimable);
  useEffect(() => {
    // Its button leaves with the claim: whoever was on it is brought back to the title.
    if (wasClaimable.current && !claimable && document.activeElement === document.body) title.current?.focus({ preventScroll: true });
    wasClaimable.current = claimable;
  }, [claimable]);
  // The server starts the next game only if somebody is there at zero; whoever comes back later waits for the host.
  const next = claimable ? null
    : secondsUntilRematch ? t('v2.multiplayer.resultats.autoRestart', { seconds: secondsUntilRematch })
      : isHost ? null : hostStarts(players, ownerSessionId, false);
  return (
    <SkyPage backTo="/" wide>
      <ResultLayout
        titleRef={title}
        title={t('v2.multiplayer.resultats.title')}
        facts={
          <>
            {durationMs === null ? null : <ResultLine>{t('v2.multiplayer.resultats.time', { time: playTime(durationMs / 1000) })}</ResultLine>}
            {/* The line keeps its place at zero, so the buttons do not move under a finger. */}
            {secondsUntilRematch === null ? null : <div role="timer"><ResultLine>{next ?? '\u00a0'}</ResultLine></div>}
          </>
        }
        picture={puzzle ? <GridPicture puzzle={puzzle} letters={entries} seatAt={seatAt} /> : null}
      >
        <ul className={cx(list, players.length > 4 && crowded)} aria-label={t('v2.multiplayer.presence.aria.players')}>
          {ranked.map((p) => (
            <li key={p.playerId} className={row}>
              <PlayerFace seat={seatOf(players, p)} pseudonym={p.pseudonym} size={38} />
              <span className={name}>{p.playerId === currentPlayerId ? t('v2.multiplayer.salon.you') : p.pseudonym}</span>
              {p.sessionId === ownerSessionId && !claimable ? <span className={hostBadge}>{t('v2.multiplayer.host.badge')}</span> : null}
              {lockedPositions.length > 0 ? <span className={count}>{t('v2.multiplayer.resultats.letterCount', { count: lettersOf(p) })}</span> : null}
            </li>
          ))}
        </ul>
        {onClaim ? (
          <>
            <p className={noHost}>{t('v2.multiplayer.coop.ownerless')}</p>
            <div className={mainAction}><ClaimButton className={cx(button, primary)} onClaim={onClaim} /></div>
          </>
        ) : null}
        {isHost ? <div className={mainAction}><button type="button" className={cx(button, primary)} onClick={onRematchNow}>{t('v2.multiplayer.resultats.rematchNow')}</button></div> : null}
        <div className={others}>
          {isHost ? <button type="button" className={cx(button, onSky)} onClick={onCancelRematch}>{t('v2.multiplayer.resultats.cancelRematch')}</button> : null}
          <button type="button" className={cx(button, onSky)} onClick={onHome}>{t('v2.multiplayer.resultats.home')}</button>
        </div>
      </ResultLayout>
    </SkyPage>
  );
}
