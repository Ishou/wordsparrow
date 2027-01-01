import { useMemo, useState } from 'react';
import { css, cx } from 'styled-system/css';
import type { Puzzle } from '@/domain';
import { seatOf, type LockedCell, type Player, type PlayerId } from '@/domain/game';
import { tallyValidatedLetters } from '@/application/game';
import { posKey } from '@/ui/components/grid/playLayout';
import { playTime } from '@/ui/home/homeText';
import { t } from '@/ui/i18n';
import { PopUpGrid } from '@/ui/page/PopUpGrid';
import { button, onSky, primary, textButton } from '@/ui/page/pageStyles';
import { focusable } from '@/ui/home/homeStyles';
import { PlayerFace } from '@/ui/page/PlayerFace';
import { ResultLayout, ResultLine } from '@/ui/page/ResultLayout';
import { SkyPage } from '@/ui/page/SkyPage';
import { ClaimCard } from './ClaimCard';
import { hostStarts } from './hostStarts';
import { LookAgain } from './LookAgain';
import { claimInView, count, crowded, list, mainAction, name, others, row, wayHome } from './resultStyles';
import { useTitleAfterClaim } from './useTitleAfterClaim';

const hostBadge = css({ flex: 'none', padding: '4px 10px', borderRadius: 'wsTag', bg: 'ws.markerSoft', color: 'ws.onMarkerSoft', fontSize: '13.5px', fontWeight: 'black' });

export interface ResultatsScreenProps {
  // Null when the server gave no usable time.
  readonly durationMs: number | null;
  readonly puzzle: Puzzle | null;
  readonly entries: ReadonlyArray<{ readonly row: number; readonly column: number; readonly letter: string }>;
  readonly players: ReadonlyArray<Player>;
  readonly currentPlayerId: PlayerId;
  /** Undefined while unknown. */
  readonly host: Player | undefined;
  readonly lockedPositions: ReadonlyArray<LockedCell>;
  // ADR-0113: cosmetic countdown to the server-driven auto-restart; the server is the timer authority.
  readonly secondsUntilRematch: number | null;
  readonly isHost: boolean;
  readonly onRematchNow: () => void;
  readonly onCancelRematch: () => void;
  /** Given while the game has no host and this player may become it. */
  readonly onClaim?: () => Promise<void>;
  /** Shows the finished grid itself; absent when it is not known. */
  readonly onLook?: () => void;
  /** Back from that grid. */
  readonly returned?: boolean;
  readonly onHome: () => void;
}

/** The end of a shared game: the grid in everyone's colours and the letters each one found (ADR-0102). */
export function ResultatsScreen({ durationMs, puzzle, entries, players, currentPlayerId, host, lockedPositions, secondsUntilRematch, isHost, onRematchNow, onCancelRematch, onClaim, onLook, returned = false, onHome }: ResultatsScreenProps) {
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
  const claimable = onClaim !== undefined;
  const title = useTitleAfterClaim(claimable);
  // The server's timer is still the former host's: it starts nothing any more.
  const [timerLost, setTimerLost] = useState(claimable);
  if (claimable && !timerLost) setTimerLost(true);
  // The server starts the next game only if somebody is there at zero; whoever comes back later waits for the host.
  const next = claimable ? null
    : secondsUntilRematch && !timerLost ? t('v2.multiplayer.resultats.autoRestart', { seconds: secondsUntilRematch })
      : isHost ? null : hostStarts(host, false);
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
        picture={puzzle ? <PopUpGrid puzzle={puzzle} letters={entries} seatAt={seatAt} /> : null}
      >
        {onLook ? <LookAgain onLook={onLook} returned={returned} /> : null}
        <ul className={cx(list, players.length > 4 && crowded)} aria-label={t('v2.multiplayer.presence.aria.players')}>
          {ranked.map((p) => (
            <li key={p.playerId} className={row}>
              <PlayerFace seat={seatOf(players, p)} pseudonym={p.pseudonym} size={38} />
              <span className={name}>{p.playerId === currentPlayerId ? t('v2.multiplayer.salon.you') : p.pseudonym}</span>
              {p === host && !claimable ? <span className={hostBadge}>{t('v2.multiplayer.host.badge')}</span> : null}
              {lockedPositions.length > 0 ? <span className={count}>{t('v2.multiplayer.resultats.letterCount', { count: lettersOf(p) })}</span> : null}
            </li>
          ))}
        </ul>
        {onClaim ? <ClaimCard className={claimInView} onClaim={onClaim} /> : null}
        {isHost ? <div className={mainAction}><button type="button" className={cx(button, primary)} onClick={onRematchNow}>{t('v2.multiplayer.resultats.rematchNow')}</button></div> : null}
        <div className={others}>
          {isHost ? <button type="button" className={cx(button, onSky)} onClick={onCancelRematch}>{t('v2.multiplayer.resultats.cancelRematch')}</button> : null}
        </div>
        <div className={wayHome}><button type="button" className={cx(textButton, focusable)} onClick={onHome}>{t('v2.multiplayer.resultats.home')}</button></div>
      </ResultLayout>
    </SkyPage>
  );
}
