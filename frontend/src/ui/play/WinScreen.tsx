import { useRef, useState, type ReactNode } from 'react';
import { Dialog } from '@ark-ui/react/dialog';
import { ShareNetwork } from '@phosphor-icons/react';
import { Link, useRouteContext } from '@tanstack/react-router';
import { css, cx } from 'styled-system/css';
import type { PuzzleRepository } from '@/application';
import type { Vibration } from '@/application/session/Vibration';
import type { SoloEntriesStore } from '@/application/solo/SoloEntriesStore';
import { Skeleton } from '@/design-system';
import type { Puzzle } from '@/domain';
import { useSubscriber } from '@/ui/components/billing';
import { focusable } from '@/ui/home/homeStyles';
import { playTime } from '@/ui/home/homeText';
import { Petals } from '@/ui/home/DayCell';
import { WeekStrip } from '@/ui/home/WeekStrip';
import { t } from '@/ui/i18n';
import { shareOrCopyInviteUrl } from '@/ui/lib/shareInvite';
import { PopUpGrid } from '@/ui/page/PopUpGrid';
import { button, onSky, primary, textButton } from '@/ui/page/pageStyles';
import { ResultLayout, ResultLine } from '@/ui/page/ResultLayout';
import { SkyPage } from '@/ui/page/SkyPage';
import { plainCard } from '@/ui/player/SettingsRow';
import { useFinale, type Finish } from './useFinale';
import { NextGrid, NextGridLink } from './NextGrid';
import { useNextDaily } from './useNextDaily';
import { finishedDay, nextDay, nextDayLabel, nextOpening, shareText } from './winText';

// Over the whole window, whatever frame the grid was played in.
const screen = css({ position: 'fixed', inset: 0, zIndex: 60, outline: 'none' });
// Seven days of 44 px stay in it: on a narrow phone it gives up its padding, then goes into the page margins.
const weekCard = cx(plainCard, css({ '--day-disc': 'color-mix(in srgb, token(colors.ws.line) 50%, token(colors.ws.surface))', padding: '10px clamp(3px, (100% - 308px) / 2, 14px) 12px', '& > ul': { marginInline: 0 }, '@media (max-width: 359px)': { marginInline: '-17px' } }));
const weekTitle = css({ margin: '0 0 6px', fontSize: '15px', fontWeight: 'black', lineHeight: '20px', textAlign: 'center' });
const inline = css({ verticalAlign: '-3px' });
const status = css({ margin: 0, fontSize: '15px', fontWeight: 'bold', textAlign: 'center', _empty: { display: 'none' } });
const later = css({ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '8px', margin: 0, fontSize: '15px', fontWeight: 'bold', lineHeight: '20px', 'ul + &': { marginTop: '8px' } });
const unseen = css({ srOnly: true });
const bud = css({ position: 'relative', display: 'grid', placeItems: 'center', flex: 'none', width: '32px', height: '32px', color: 'ws.text', fontSize: '12px', fontWeight: 'black', '& svg': { position: 'absolute', inset: 0, width: '100%', height: '100%', fill: 'ws.actionSoft' }, '& span': { position: 'relative' } });
const links = css({ display: 'flex', flexWrap: 'wrap', justifyContent: 'center', columnGap: '20px' });

export interface WinScreenProps {
  readonly puzzle: Puzzle;
  // Time played, 0 when none was recorded.
  readonly seconds: number;
  /** Set when the grid was finished just now, rather than opened again. */
  readonly finish?: Finish;
  readonly vibration?: Vibration;
  readonly puzzleRepository: PuzzleRepository;
  readonly soloEntriesStore: SoloEntriesStore;
  /** Letters were revealed or the solution seen: a bud, without time or anything to share (ADR-0135). */
  readonly helped?: boolean;
  readonly onReplay: () => void;
  // Shows the finished grid itself.
  readonly onDismiss: () => void;
}

/** What a finished grid shows, once solved and each time it is opened again. */
export function WinScreen(props: WinScreenProps) {
  if (props.puzzle.paper) return <PaperWin {...props} number={props.puzzle.paper.number} />;
  if (props.puzzle.authored) return <AuthoredWin {...props} author={props.puzzle.authored.authorName} />;
  return props.puzzle.custom ? <CustomWin {...props} /> : <DailyWin {...props} />;
}

/** Whoever made the grid is waiting to hear about it. */
function AuthoredWin({ author, ...props }: WinScreenProps & { readonly author: string }) {
  const { seconds } = props;
  const [copied, setCopied] = useState(false);
  const tell = () => {
    shareOrCopyInviteUrl(`${window.location.origin}/pour-toi/${props.puzzle.id}`, seconds > 0 ? t('authored.win.tell.text', { time: playTime(seconds) }) : t('authored.win.tell.text.noTime'))
      .then((result) => setCopied(result === 'copied'))
      .catch(() => setCopied(false));
  };
  return (
    <Win {...props} day={t('authored.play.title', { author })}>
      <button type="button" className={cx(button, primary)} onClick={tell}><ShareNetwork size={19} weight="bold" aria-hidden="true" />{t('authored.win.tell', { author })}</button>
      <p role="status" className={status}>{copied ? t('authored.win.copied') : ''}</p>
      <Link to="/play" replace state={{ goesOn: true }} className={cx(button, onSky)}>{t('authored.win.daily')}</Link>
      <Link to="/creer" replace state={{ goesOn: true }} className={cx(button, onSky)}>{t('authored.win.make')}</Link>
    </Win>
  );
}

function PaperWin({ number, ...props }: WinScreenProps & { readonly number: number }) {
  const { puzzle, puzzleRepository, soloEntriesStore } = props;
  return <Win {...props} day={t('paper.play.title', { number })}><NextGrid puzzleId={puzzle.id} {...{ puzzleRepository, soloEntriesStore }} /></Win>;
}

function CustomWin(props: WinScreenProps) {
  const { width, height } = props.puzzle;
  return (
    <Win {...props} day={t('play.win.size', { width, height })}>
      <Link to="/sur-mesure" replace state={{ goesOn: true }} className={cx(button, primary)}>{t('play.win.newCustom')}</Link>
    </Win>
  );
}

function DailyWin(props: WinScreenProps) {
  const { puzzle, seconds, helped = false, puzzleRepository, soloEntriesStore } = props;
  const { todayIso, date, next, week, loading, upToDate } = useNextDaily({ puzzleId: puzzle.id, isSubscriber: useSubscriber(), puzzleRepository, soloEntriesStore });
  const { winSharePlace } = useRouteContext({ from: '__root__' });
  const [copied, setCopied] = useState(false);
  const share = () => {
    if (date === null) return;
    shareOrCopyInviteUrl(`${window.location.origin}/play?date=${date}${winSharePlace ? `&de=${winSharePlace}` : ''}`, shareText(date, seconds))
      .then((result) => setCopied(result === 'copied'))
      .catch(() => setCopied(false));
  };
  const day = date !== null ? finishedDay(date, todayIso) : loading ? <Skeleton width={104} height={16} className={inline} style={{ display: 'inline-block' }} /> : null;
  const opening = (
    <p className={later}>
      <span className={bud} aria-hidden="true"><Petals /><span>{nextDay(todayIso).getUTCDate()}</span></span>
      <span className={unseen}>{nextDayLabel(todayIso)} </span>
      {t(upToDate ? 'play.win.opens.upToDate' : 'play.win.opens', { when: nextOpening(todayIso, new Date()) })}
    </p>
  );
  return (
    <Win {...props} day={day}>
      {week.length > 0 ? (
        <section className={weekCard} aria-busy={loading || undefined}>
          <h2 className={weekTitle}>{t('home.week.title')}</h2>
          <WeekStrip days={week} />
          {opening}
        </section>
      ) : opening}
      <NextGridLink {...{ next, loading, upToDate, todayIso }} />
      {!helped && (date !== null || loading) ? (
        <button type="button" className={cx(button, onSky)} onClick={share} disabled={date === null} aria-busy={date === null || undefined}>
          <ShareNetwork size={19} weight="bold" aria-hidden="true" />
          {t(seconds > 0 ? 'play.win.share' : 'play.win.share.grid')}
        </button>
      ) : null}
      <p role="status" className={status}>{copied ? t('play.win.share.copied') : ''}</p>
    </Win>
  );
}

function Win({ puzzle, seconds, finish: justNow, helped = false, vibration, soloEntriesStore, onReplay, onDismiss, day, children }: WinScreenProps & { readonly day: ReactNode; readonly children: ReactNode }) {
  const finish = helped ? undefined : justNow;
  const time = seconds > 0 && !helped ? playTime(seconds) : null;
  const dialog = useRef<HTMLDivElement>(null);
  const finale = useFinale(dialog, finish, vibration);
  const [letters] = useState(() => soloEntriesStore.load(puzzle.id));
  return (
    <Dialog.Root open modal closeOnInteractOutside={false} initialFocusEl={() => dialog.current} onOpenChange={({ open }) => { if (!open) onDismiss(); }}>
      <Dialog.Content ref={dialog} className={screen} {...finale} aria-label={t('play.win.aria.dialog')}>
        <SkyPage backTo="/" wide inDialog>
          <ResultLayout
            title={t(helped ? 'play.win.headline.helped' : 'play.win.headline')}
            facts={day === null && time === null ? null : <ResultLine>{day}{time === null ? null : t(day === null ? 'play.win.time' : 'play.win.inTime', { time })}</ResultLine>}
            picture={<PopUpGrid puzzle={puzzle} letters={letters} fresh={finish !== undefined} inBud={helped} />}
            prominent
          >
            {children}
            <div className={links}>
              <button type="button" className={cx(textButton, focusable)} onClick={onDismiss}>{t('play.win.look')}</button>
              <button type="button" className={cx(textButton, focusable)} onClick={onReplay}>{t('play.win.replay')}</button>
            </div>
          </ResultLayout>
        </SkyPage>
      </Dialog.Content>
    </Dialog.Root>
  );
}
