import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { css } from 'styled-system/css';
import { seatOf, type Player, type PlayerId } from '@/domain/game';
import { useAnnouncer } from '@/ui/components/a11y/Announcer';
import { RACE_COUNTDOWN_MS } from '@/ui/components/lobby/lobbyView';
import { t } from '@/ui/i18n';
import { play } from '@/ui/lib/motion';
import { PlayerFace } from '@/ui/page/PlayerFace';
import { PlayWaiting } from '@/ui/play/PlayWaiting';

const LONGEST = RACE_COUNTDOWN_MS / 1000;
const secondsBefore = (startsAtMs: number) => Math.min(LONGEST, Math.max(0, Math.ceil((startsAtMs - Date.now()) / 1000)));

/** The seconds left before a race starts, 0 once it has; says both ends of the wait, after why it began. */
export function useRaceStart(startsAtMs: number | null, why: string | null): number {
  const [tick, setTick] = useState(0);
  const { say } = useAnnouncer();
  const seconds = startsAtMs === null ? 0 : secondsBefore(startsAtMs);
  useEffect(() => {
    if (startsAtMs === null || seconds === 0) return;
    const next = window.setTimeout(() => setTick((n) => n + 1), Math.max(0, startsAtMs - (seconds - 1) * 1000 - Date.now()));
    return () => window.clearTimeout(next);
  }, [startsAtMs, seconds, tick]);
  const before = useRef(0);
  useEffect(() => {
    if (seconds === LONGEST && before.current === 0) say([why, t('v2.multiplayer.race.sr.startsIn', { count: LONGEST })].filter(Boolean).join('. '));
    // Apart from the polite messages: the first clue, said at the same instant, would erase it.
    if (seconds === 0 && before.current > 0) say(t('v2.multiplayer.race.sr.go'), { assertive: true });
    before.current = seconds;
  }, [seconds, say, why]);
  return seconds;
}

const digit = css({ fontFamily: 'wsDisplay', fontSize: '150px', fontWeight: 'semibold', lineHeight: 1, fontVariantNumeric: 'tabular-nums', color: 'ws.skyAccent', textShadow: 'calc(var(--paper-side) * -0.01em) -0.01em 0 token(colors.ws.sheetEdge), calc(var(--paper-side) * 0.04em) 0.045em 0 token(colors.ws.shade)', _strongContrast: { textShadow: 'none' }, _lying: { fontSize: '84px' } });
const faces = css({ display: 'flex', flexWrap: 'wrap', justifyContent: 'center', gap: '16px 8px', maxWidth: '360px', margin: 0, padding: 0, listStyle: 'none', _lying: { flexWrap: 'nowrap', maxWidth: 'calc(100vw - 48px)' } });
const racer = css({ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '6px', width: '76px', minWidth: 0, fontFamily: 'wsUi', fontSize: '14px', fontWeight: 'black', lineHeight: '18px', color: 'ws.skyText' });
const name = css({ maxWidth: '100%', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' });

/** 3, 2, 1: nobody sees a clue before the others (ADR-0133). */
export function RaceStart({ seconds, again, why, players, currentPlayerId }: {
  readonly seconds: number;
  /** Not the first race of these players. */
  readonly again: boolean;
  /** What cut the former race short, if anything did. */
  readonly why: string | null;
  readonly players: ReadonlyArray<Player>;
  readonly currentPlayerId: PlayerId;
}) {
  const digitRef = useRef<HTMLSpanElement>(null);
  useLayoutEffect(() => {
    play(digitRef.current, 'digit', [{ transform: 'scale(1.15)', opacity: 0 }, { transform: 'none', opacity: 1 }], { duration: 'passage' });
  }, [seconds]);
  return (
    <PlayWaiting title={t(again ? 'v2.multiplayer.race.again' : 'v2.multiplayer.race.title')} titleAlone text={why ?? t('v2.multiplayer.race.sameGrid')} announced={false}>
      <span ref={digitRef} className={digit} aria-hidden="true">{seconds}</span>
      {/* Already a grid on screen for `pwa.ts`: a reload would cost seconds of the race. */}
      <ul data-grid-view="" className={faces} aria-label={t('v2.multiplayer.presence.aria.players')}>
        {players.map((p) => (
          <li key={p.playerId} className={racer}>
            <PlayerFace seat={seatOf(players, p)} pseudonym={p.pseudonym} size={48} />
            <span className={name}>{p.playerId === currentPlayerId ? t('v2.multiplayer.salon.you') : p.pseudonym}</span>
          </li>
        ))}
      </ul>
    </PlayWaiting>
  );
}
