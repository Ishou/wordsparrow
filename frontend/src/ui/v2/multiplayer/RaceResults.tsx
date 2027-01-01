import { useCallback, useEffect, useRef, useState, type MouseEvent } from 'react';
import { css, cx } from 'styled-system/css';
import type { Puzzle } from '@/domain';
import { isAway, isRaceOver, seatOf, type Instant, type Lobby, type Player, type PlayerId, type Race, type RaceStanding } from '@/domain/game';
import { useAnnouncer } from '@/ui/components/a11y/Announcer';
import { playTime } from '@/ui/home/homeText';
import { t } from '@/ui/i18n';
import { PopUpGrid } from '@/ui/page/PopUpGrid';
import { button, onSky, primary, textButton } from '@/ui/page/pageStyles';
import { focusable } from '@/ui/home/homeStyles';
import { PlayerFace } from '@/ui/page/PlayerFace';
import { ResultLayout, ResultLine } from '@/ui/page/ResultLayout';
import { SkyPage } from '@/ui/page/SkyPage';
import { ClaimButton } from './ClaimButton';
import { ClaimCard } from './ClaimCard';
import { hostStarts } from './hostStarts';
import { LookAgain } from './LookAgain';
import { EndRaceSheet, GiveUpSheet, type RaceEnding } from './RaceQuestions';
import { claimInView, count, crowded, list, mainAction, name, others, row, wayHome } from './resultStyles';

const noHost = css({ margin: '6px 0 0', textAlign: 'center', color: 'inherit', fontFamily: 'wsUi', fontSize: '16px', fontWeight: 'bold', lineHeight: '22px' });
const claim = css({ display: 'flex', flexDirection: 'column', gap: '8px' });
const place = css({ flex: 'none', width: '14px', fontFamily: 'wsDisplay', fontSize: '19px', fontWeight: 'semibold' });
const muted = css({ flex: 'none', display: 'flex', alignItems: 'center', gap: '9px', color: 'ws.textMuted', fontSize: '15px', fontWeight: 'bold', fontVariantNumeric: 'tabular-nums' });
const note = css({ display: 'block', color: 'ws.textMuted', fontSize: '13.5px', fontWeight: 'bold', lineHeight: '17px' });
// On the narrowest phones the name needs its room; the share stays written.
const bar = css({ '@media (max-width: 359px)': { display: 'none' }, width: '64px', height: '8px', borderRadius: '4px', overflow: 'hidden', bg: 'ws.surfaceSoft', boxShadow: 'inset 0 0 0 1px token(colors.ws.line)' });
const filled = css({ display: 'block', height: '100%', borderRadius: '4px', bg: 'ws.action' });

export interface RaceResultsProps {
  /** The lobby's: COMPLETED once somebody has won. */
  readonly state: Lobby['state'];
  readonly race: Race;
  readonly startedAt: Instant;
  readonly players: ReadonlyArray<Player>;
  readonly currentPlayerId: PlayerId;
  /** Undefined while unknown. */
  readonly host: Player | undefined;
  readonly isHost: boolean;
  /** Two players there, without whom no race starts. */
  readonly canStart: boolean;
  /** This player's own grid, as they left it. */
  readonly puzzle: Puzzle | null;
  readonly entries: ReadonlyArray<{ readonly row: number; readonly column: number; readonly letter: string }>;
  /** How far this device's clock is ahead of the server's. */
  readonly clockOffsetMs?: number;
  readonly onFinish: () => void;
  readonly onGiveUp: () => void;
  readonly onRematch: () => void;
  readonly onReturnToSalon: () => void;
  /** Given while the game has no host and this player may become it. */
  readonly onClaim?: () => Promise<void>;
  /** Shows the finished grid itself, to a player who finished it. */
  readonly onLook?: () => void;
  /** Back from that grid. */
  readonly returned?: boolean;
  readonly onHome: () => void;
}

function stillPlaying(standings: readonly RaceStanding[], me: PlayerId): string | null {
  const playing = standings.filter((s) => s.playing);
  const [first, second, ...more] = playing.filter((s) => s.playerId !== me);
  if (!first) return playing.length > 0 ? t('v2.multiplayer.race.youPlay') : null;
  if (!second) return t('v2.multiplayer.race.onePlays', { name: first.pseudonym });
  if (more.length === 0) return t('v2.multiplayer.race.twoPlay', { first: first.pseudonym, second: second.pseudonym });
  return t('v2.multiplayer.race.manyPlay', { count: more.length + 2 });
}

const NEXT_RACE_MS = 10_000;

const secondsTo = (end: number): number => Math.ceil((end - Date.now()) / 1000);

// The device's clock may be wrong, so the wait is never said to be longer than it can be.
const endOf = (nextStartAt: Instant, clockOffsetMs: number): number => Math.min(Date.parse(nextStartAt) + clockOffsetMs, Date.now() + NEXT_RACE_MS);

/** The end of a race for this player, while others may still be playing (ADR-0133). */
export function RaceResults({ state, race, startedAt, players, currentPlayerId, host, isHost, canStart, puzzle, entries, clockOffsetMs = 0, onFinish, onGiveUp, onRematch, onReturnToSalon, onClaim, onLook, returned = false, onHome }: RaceResultsProps) {
  const { standings, nextStartAt } = race;
  const title = useRef<HTMLHeadingElement>(null);
  // Back finds the page where it was left.
  const cameBack = useRef(returned).current;
  useEffect(() => { if (!cameBack) title.current?.focus({ preventScroll: true }); }, [cameBack]);

  const [seconds, setSeconds] = useState<number | null>(null);
  useEffect(() => {
    if (nextStartAt === null) return setSeconds(null);
    const end = endOf(nextStartAt, clockOffsetMs);
    const tick = () => setSeconds(secondsTo(end));
    tick();
    const timer = setInterval(tick, 1000);
    return () => clearInterval(timer);
  }, [nextStartAt, clockOffsetMs]);
  const playing = stillPlaying(standings, currentPlayerId);
  const mine = standings.find((s) => s.playerId === currentPlayerId);
  const myPlace = mine?.rank ?? null;
  const gaveUp = mine?.gaveUp === true;
  const unfinished = mine !== undefined && myPlace === null && !gaveUp;
  const winner = standings.find((s) => s.rank === 1);
  const over = isRaceOver(state, race);
  const nobodyFinished = over && state !== 'COMPLETED';
  const heading = myPlace === 1 ? t('v2.multiplayer.race.youWon')
    : winner ? t('v2.multiplayer.race.won', { name: winner.pseudonym })
      : state === 'COMPLETED' ? t('v2.multiplayer.race.wonByGone')
        : t(nobodyFinished ? 'v2.multiplayer.race.nobodyFinished' : 'v2.multiplayer.race.youGaveUp');

  const claimable = onClaim !== undefined;
  // Without a host, nobody could start it either.
  const alone = over && playing === null && !canStart && !claimable;
  // Two are there and nothing counts down: the host alone can start it.
  const waits = alone ? t('v2.multiplayer.race.waitsForOne') : playing === null && nextStartAt === null && !isHost && !claimable ? hostStarts(host, true) : null;
  // Some buttons leave with the race: whoever was on one is brought back to the title.
  useEffect(() => { if (document.activeElement === document.body) title.current?.focus({ preventScroll: true }); }, [over, unfinished, claimable, canStart]);

  const [asking, setAsking] = useState<RaceEnding | 'giveUp' | null>(null);
  const opener = useRef<HTMLElement | null>(null);
  const ask = (question: RaceEnding | 'giveUp') => (e: MouseEvent<HTMLElement>) => {
    opener.current = e.currentTarget;
    setAsking(question);
  };
  const closeQuestion = useCallback(() => setAsking(null), []);
  const confirm = (action: () => void) => () => {
    opener.current = null;
    setAsking(null);
    action();
  };
  const question = { state, race, currentPlayerId, onClose: closeQuestion, finalFocusEl: () => (opener.current?.isConnected ? opener.current : title.current) };

  // One message at a time: a second one said at once would erase the first.
  const { say } = useAnnouncer();
  const told = useRef<{ readonly place: number | null; readonly next: Instant | null; readonly heading: string; readonly gaveUp: boolean; readonly waits: string | null }>(cameBack ? { place: myPlace, next: nextStartAt, heading, gaveUp, waits } : { place: null, next: null, heading, gaveUp, waits: null });
  useEffect(() => {
    const { place: toldPlace, next, heading: toldHeading, gaveUp: toldGaveUp, waits: toldWaits } = told.current;
    told.current = { place: myPlace, next: nextStartAt, heading, gaveUp, waits };
    const left = nextStartAt === null || nextStartAt === next ? 0 : secondsTo(endOf(nextStartAt, clockOffsetMs));
    const news = [
      gaveUp && !toldGaveUp ? `${t('v2.multiplayer.race.youGaveUp')}.` : null,
      over && heading !== toldHeading ? `${heading}.` : null,
      // The title, which has the focus, already says who won.
      myPlace !== null && myPlace > 1 && myPlace !== toldPlace ? t('v2.multiplayer.race.youFinished', { place: myPlace }) : null,
      left > 0 ? t('v2.multiplayer.race.sr.nextIn', { count: left }) : null,
      nextStartAt === null && next !== null ? playing : null,
      waits !== toldWaits ? waits : null,
    ].filter((text) => text !== null);
    if (news.length > 0) say(news.join(' '));
  }, [clockOffsetMs, gaveUp, heading, myPlace, nextStartAt, over, playing, say, waits]);

  const ranked = [...standings].sort((a, b) => (a.rank ?? Infinity) - (b.rank ?? Infinity) || (nobodyFinished ? 0 : Number(a.gaveUp ?? false) - Number(b.gaveUp ?? false)) || b.percent - a.percent || a.seat - b.seat);
  const late = players.filter((p) => !standings.some((s) => s.playerId === p.playerId));
  const nameOf = (p: { readonly playerId: PlayerId; readonly pseudonym: string }) => (p.playerId === currentPlayerId ? t('v2.multiplayer.salon.you') : p.pseudonym);
  return (
    <SkyPage backTo="/" wide={mine !== undefined}>
      <ResultLayout
        titleRef={title}
        title={heading}
        facts={
          <>
            {mine ? null : <ResultLine>{t('v2.multiplayer.race.youStartNext')}</ResultLine>}
            {/* The line keeps its place when it has nothing to say, so the buttons do not move under a finger. */}
            {seconds === null
              ? <ResultLine>{playing ?? waits ?? '\u00a0'}</ResultLine>
              : <div role="timer"><ResultLine>{seconds > 0 ? t('v2.multiplayer.race.nextIn', { seconds }) : '\u00a0'}</ResultLine></div>}
          </>
        }
        picture={mine && puzzle ? <PopUpGrid puzzle={puzzle} letters={entries} unfinished={myPlace === null} /> : null}
      >
        {onLook && myPlace !== null ? <LookAgain onLook={onLook} returned={returned} /> : null}
        <ul className={cx(list, ranked.length + late.length > 4 && crowded)} aria-label={t('v2.multiplayer.presence.aria.players')}>
          {ranked.map((s) => {
            const offline = isAway(s);
            const stopped = s.gaveUp === true && !nobodyFinished;
            const status = offline ? t('lobby.playerList.aria.disconnected') : stopped ? t(s.playerId === currentPlayerId ? 'v2.multiplayer.race.gaveUpYou' : 'v2.multiplayer.race.gaveUp') : null;
            return (
              <li key={s.playerId} className={row}>
                <span className={place}>{s.rank}</span>
                <PlayerFace seat={s.seat} pseudonym={s.pseudonym} size={38} offline={offline} />
                <span className={name}>{nameOf(s)}{status ? <span className={note}>{status}</span> : null}</span>
                {stopped ? null : s.finishedAt === null
                  ? <span className={muted}><span className={bar}><span className={filled} style={{ width: `${s.percent}%` }} /></span>{t('v2.multiplayer.race.percent', { percent: s.percent })}</span>
                  : <span className={count}>{playTime((Date.parse(s.finishedAt) - Date.parse(startedAt)) / 1000)}</span>}
              </li>
            );
          })}
          {late.map((p) => (
            <li key={p.playerId} className={row}>
              <span className={place} />
              <PlayerFace seat={seatOf(players, p)} pseudonym={p.pseudonym} size={38} />
              <span className={name}>{nameOf(p)}<span className={note}>{t('v2.multiplayer.race.startsNext')}</span></span>
            </li>
          ))}
        </ul>
        {onClaim && !unfinished ? <ClaimCard className={claimInView} onClaim={onClaim} /> : null}
        {unfinished || (isHost && over && canStart) ? (
          <div className={mainAction}>
            {unfinished
              ? <button type="button" className={cx(button, primary)} onClick={onFinish}>{t('v2.multiplayer.race.finish')}</button>
              : <button type="button" className={cx(button, primary)} onClick={onRematch}>{t('v2.multiplayer.race.rematch')}</button>}
          </div>
        ) : null}
        {onClaim && unfinished ? (
          <div className={claim}>
            <p className={noHost}>{t('v2.multiplayer.coop.ownerless')}</p>
            <ClaimButton className={cx(button, onSky)} onClaim={onClaim} />
          </div>
        ) : null}
        <div className={others}>
          {/* Pale for a host still racing: it would end their own race too. */}
          {unfinished && isHost && canStart ? <button type="button" className={cx(button, onSky)} onClick={onRematch}>{t('v2.multiplayer.race.rematch')}</button> : null}
          {isHost && !over && canStart ? <button type="button" className={cx(button, onSky)} onClick={ask('skip')}>{t('v2.multiplayer.race.skip')}</button> : null}
          {isHost ? <button type="button" className={cx(button, onSky)} onClick={over ? onReturnToSalon : ask('salon')}>{t('v2.multiplayer.resultats.cancelRematch')}</button> : null}
          {unfinished ? <button type="button" className={cx(button, onSky)} onClick={ask('giveUp')}>{t('v2.multiplayer.race.giveUp')}</button> : null}
        </div>
        <div className={wayHome}><button type="button" className={cx(textButton, focusable)} onClick={onHome}>{t('v2.multiplayer.resultats.home')}</button></div>
      </ResultLayout>
      <GiveUpSheet {...question} open={asking === 'giveUp' && unfinished} onConfirm={confirm(onGiveUp)} />
      <EndRaceSheet {...question} ending={asking === 'giveUp' ? null : asking} onConfirm={confirm(asking === 'salon' ? onReturnToSalon : onRematch)} />
    </SkyPage>
  );
}
