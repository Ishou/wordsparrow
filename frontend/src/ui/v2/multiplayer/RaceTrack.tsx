import { FlagCheckered } from '@phosphor-icons/react';
import { css, cx } from 'styled-system/css';
import { playTime } from '@/ui/home/homeText';
import { t } from '@/ui/i18n';
import { PlayerFace } from '@/ui/page/PlayerFace';
import { nameOf, racerInWords, type Racer } from './raceModel';

// A racer is as wide as the way their face can go, so that a shift in percent of themselves is their share of the race.
const slides = { position: 'absolute', transition: 'transform token(durations.eclosion) token(easings.arrive)', _motionReduce: { transition: 'none' } } as const;

const track = css({ position: 'relative', height: '50px', marginBlock: '-3px', color: 'ws.skyText', fontFamily: 'wsUi' });
const beforeFlag = css({ marginRight: '22px' });
const flag = css({ position: 'absolute', top: '16px', right: '-22px' });
const way = css({ position: 'absolute', top: '23px', insetInline: 0, height: '5px', borderRadius: '2px', overflow: 'hidden', bg: 'ws.cell', boxShadow: '0 0 0 1px token(colors.ws.skyText)', _strongContrast: { boxShadow: '0 0 0 1.5px token(colors.ws.skyText)' }, '@media (forced-colors: active)': { outline: '1px solid CanvasText' } });
const done = css({ ...slides, insetBlock: 0, left: 0, right: '22px', _before: { content: '""', position: 'absolute', insetBlock: 0, right: 'calc(100% - 11px)', width: '100%', bg: 'ws.cellAction', '@media (forced-colors: active)': { forcedColorAdjust: 'none', bg: 'Highlight' } } });
const runner = css({ ...slides, top: '-1px', left: 0, right: '22px', pointerEvents: 'none' });
// Fades out where it stands.
const gone = css({ opacity: 0, transition: 'opacity token(durations.passage) token(easings.part)' });
const below = css({ top: '29px' });
const ring = css({ display: 'block', width: '22px', borderRadius: '28%', outline: '1.5px solid token(colors.ws.cell)' });
const placeLabel = css({ position: 'absolute', top: 0, left: '27px', fontSize: '14px', fontWeight: 'black', lineHeight: '22px', whiteSpace: 'nowrap' });
const placeBefore = css({ left: 'auto', right: 'calc(100% + 5px)' });

const at = ({ percent }: Racer) => ({ transform: `translateX(${percent}%)` });

/** On a phone, everybody on one line in place of the players of a shared game (ADR-0133). */
export function RaceTrack({ racers, won }: { readonly racers: readonly Racer[]; readonly won: boolean }) {
  const mine = racers.find(({ me }) => me);
  return (
    <div className={cx(track, !won && beforeFlag)} role="img" aria-label={racers.map(racerInWords).join(' ; ')}>
      <span className={way}>{mine ? <span className={done} style={at(mine)} /> : null}</span>
      {racers.map((racer) => (
        <span key={racer.playerId} className={cx(runner, racer.me && below, racer.place === null && gone)} style={{ ...at(racer), zIndex: racers.length - (racer.place ?? racers.length) }}>
          <span className={ring}><PlayerFace pseudonym={racer.pseudonym} seat={racer.seat} size={22} offline={racer.offline} /></span>
          {racer.me && racer.place !== null ? <span className={cx(placeLabel, racer.percent > 80 && placeBefore)}>{racer.place === 1 ? t('v2.multiplayer.race.first') : t('v2.multiplayer.race.place', { place: racer.place })}</span> : null}
        </span>
      ))}
      {won ? null : <FlagCheckered className={flag} size={18} weight="fill" />}
    </div>
  );
}

// Eight of them and « Voir le résultat » still hold on a low screen.
const LOW = '@media (max-height: 760px)';
const lanes = css({ display: 'flex', flexDirection: 'column', gap: '2px', [LOW]: { gap: 0 }, margin: 0, padding: 0, listStyle: 'none', fontSize: '14px', fontWeight: 'bold', lineHeight: '16px' });
const lane = css({ display: 'grid', gridTemplateColumns: '12px 66px minmax(0, 1fr)', alignItems: 'center', gap: '10px', height: '30px', [LOW]: { height: '25px', lineHeight: '13px' }, marginInline: '-8px', paddingInline: '8px', borderRadius: 'wsControlSmall' });
const myLane = css({ bg: 'ws.surfaceSoft', fontWeight: 'black' });
const number = css({ fontWeight: 'black' });
const inWords = css({ srOnly: true });
const cut = css({ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' });
const offlineNote = css({ display: 'block', color: 'ws.textMuted', fontSize: '12px', fontWeight: 'bold', lineHeight: '13px', [LOW]: { lineHeight: '12px' } });
const stopped = css({ color: 'ws.textMuted', fontSize: '13px' });
const groove = css({ position: 'relative', height: '24px' });
const laneWay = css({ position: 'absolute', top: '10px', insetInline: 0, height: '5px', borderRadius: '2px', overflow: 'hidden', bg: 'ws.cell', boxShadow: '0 0 0 1px token(colors.ws.controlLine)', '@media (forced-colors: active)': { outline: '1px solid CanvasText' } });
const laneDone = css({ ...slides, insetBlock: 0, left: 0, right: '24px', _before: { content: '""', position: 'absolute', insetBlock: 0, right: 'calc(100% - 12px)', width: '100%', bg: 'ws.cellAction', '@media (forced-colors: active)': { forcedColorAdjust: 'none', bg: 'Highlight' } } });
const laneRunner = css({ ...slides, top: 0, left: 0, right: '24px' });
const arrivedIn = css({ position: 'absolute', right: '32px', lineHeight: '24px', whiteSpace: 'nowrap', fontWeight: 'black', fontVariantNumeric: 'tabular-nums' });

/** On a computer, a lane each, in the order of the seats. */
export function RaceLanes({ racers, startedAt }: { readonly racers: readonly Racer[]; readonly startedAt: string }) {
  return (
    <ul className={lanes} aria-label={t('v2.multiplayer.presence.aria.players')}>
      {racers.map((racer) => (
        <li key={racer.playerId} className={cx(lane, racer.me && myLane)}>
          <span className={inWords}>{racerInWords(racer)}</span>
          <span className={number} aria-hidden="true">{racer.place}</span>
          <span className={cut} aria-hidden="true">{nameOf(racer)}{racer.offline ? <span className={offlineNote}>{t('lobby.playerList.aria.disconnected')}</span> : null}</span>
          {racer.gaveUp ? <span className={stopped} aria-hidden="true">{t('v2.multiplayer.race.gaveUp')}</span> : <span className={groove} aria-hidden="true">
            {racer.finishedAt === null ? <span className={laneWay}>{racer.me ? <span className={laneDone} style={at(racer)} /> : null}</span>
              : <span className={arrivedIn}>{playTime((Date.parse(racer.finishedAt) - Date.parse(startedAt)) / 1000)}</span>}
            <span className={laneRunner} style={at(racer)}><PlayerFace pseudonym={racer.pseudonym} seat={racer.seat} size={24} offline={racer.offline} /></span>
          </span>}
        </li>
      ))}
    </ul>
  );
}
