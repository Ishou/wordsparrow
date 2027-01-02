import type { ReactNode } from 'react';
import { Link } from '@tanstack/react-router';
import { ArrowLeft, Trophy } from '@phosphor-icons/react';
import { css, cx } from 'styled-system/css';
import type { DisplayStore } from '@/application/session/DisplayStore';
import type { SoundStore } from '@/application/session/SoundStore';
import { Lockup } from '@/design-system';
import { focusable } from '@/ui/home/homeStyles';
import { SkyBody } from '@/ui/home/SkyBody';
import { t } from '@/ui/i18n';
import { useIsDesktop } from '@/ui/lib/useIsDesktop';
import { headerButton } from './headerButton';
import { GameMenu, type GameAction } from './GameMenu';

const bar = css({ position: 'relative', zIndex: 3, flex: 'none', display: 'flex', alignItems: 'center', gap: '10px', width: '100%', padding: '8px 10px', color: 'ws.skyText', '@media (max-width: 359px)': { '--beside': '6px', gap: '6px', paddingInline: '8px' }, lg: { padding: '14px 48px' } });
const brand = css({ display: 'inline-flex', alignItems: 'center', minHeight: '44px', marginLeft: '-8px', marginRight: 'auto', paddingInline: '8px 13px', borderRadius: 'wsTouchPill', textDecoration: 'none' });
const game = css({ containerType: 'inline-size', position: 'relative', flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', gap: '3px' });
const heading = css({ margin: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', fontFamily: 'wsDisplay', fontSize: '16.5px', fontWeight: 'semibold', lineHeight: '22px' });
// « Mer. 24 » rather than « Merc… » where the buttons leave no room for the day; with a month, the weekday goes last of all.
const DAY = /^(\p{L}{3})\p{L}+ (\d+(?:er)?)$/u;
const DATE = /^(\p{L}{3})\p{L}+ (\d+(?:er)?) (\p{L}+)$/u;
const SHEET = / n° \d+$/u;
const whole = css({ '@container (max-width: 111.98px)': { srOnly: true } });
const brief = css({ display: 'none', '@container (max-width: 111.98px)': { display: 'inline' } });
const wholeDate = css({ '@container (max-width: 203.98px)': { srOnly: true } });
const shortDate = css({ display: 'none', '@container (min-width: 118px) and (max-width: 203.98px)': { display: 'inline' } });
const briefDate = css({ display: 'none', fontSize: '14px', '@container (max-width: 117.98px)': { display: 'inline' } });
const shortMonth = (month: string): string => month.replace(/^(janv|févr|avr|juil|sept|oct|nov|déc)\p{L}+$/u, '$1.');

function DayName({ title }: { readonly title: string }) {
  const day = DAY.exec(title);
  if (day) return <><span className={whole}>{title}</span><span className={brief} aria-hidden="true">{`${day[1]}. ${day[2]}`}</span></>;
  const date = DATE.exec(title);
  const sheet = SHEET.exec(title)?.[0].replace(' n', 'N');
  if (!date && !sheet) return title;
  const short = date ? `${date[2]} ${shortMonth(date[3]!)}` : sheet;
  return <><span className={wholeDate}>{title}</span><span className={shortDate} aria-hidden="true">{date ? `${date[1]}. ${short}` : short}</span><span className={briefDate} aria-hidden="true">{short}</span></>;
}
const advance = css({ display: 'flex', alignItems: 'center', gap: '8px', minHeight: '16px', fontSize: '14px', lineHeight: '16px' });
const track = css({ width: '52px', minWidth: 0, height: '6px', borderRadius: '3px', overflow: 'hidden', bg: 'ws.cell', boxShadow: 'inset 0 0 0 1px token(colors.ws.controlLine)', _strongContrast: { outline: '2px solid token(colors.ws.controlLine)' }, '@media (forced-colors: active)': { outline: '1px solid CanvasText' } });
const crowd = css({ position: 'relative', flex: 1, minWidth: 0 });
const clock = css({ flex: 'none', display: 'flex', flexDirection: 'column', gap: '4px', fontSize: '15px', lineHeight: '18px', '& > [role=progressbar]': { width: '100%' }, '@media (max-width: 359px)': { fontSize: '13px' } });
const unseen = css({ srOnly: true });
const done = css({ display: 'block', height: '100%', borderRadius: '3px', bg: 'ws.cellAction', '@media (forced-colors: active)': { forcedColorAdjust: 'none', bg: 'Highlight' } });
// In place of the title: over the grid a message could hide the cell in hand, and in the flow it would resize the grid.
const instead = css({ position: 'absolute', inset: 0, display: 'flex', flexDirection: 'column', alignItems: 'flex-start', justifyContent: 'center', pointerEvents: 'none', '&:not(:empty) ~ *': { opacity: 0 } });

const wideSky = css({ position: 'absolute', top: '4px', right: '44px', width: '130px', height: '130px', pointerEvents: 'none' });

/** The way back and, on a computer, the logo; the same place while a grid loads and once it is there. */
export function PlayBar({ onBack, children }: { readonly onBack: () => void; readonly children?: ReactNode }) {
  const isDesktop = useIsDesktop();
  return (
    <header className={bar}>
      <button type="button" data-way-back className={cx(headerButton, focusable)} onClick={onBack} aria-label={t('common.back')}>
        <ArrowLeft size={21} weight="bold" aria-hidden="true" />
      </button>
      {isDesktop ? <SkyBody className={wideSky} /> : null}
      {isDesktop ? <Link to="/" className={cx(brand, focusable)} aria-label={t('home.sky.brandAria')}><Lockup /></Link> : null}
      {children}
    </header>
  );
}

/** What is being played, with room under it for how far it is, unless that is said elsewhere. */
export function PlayTitle({ title, alone, messages, children }: { readonly title: string; readonly alone?: boolean; readonly messages?: ReactNode; readonly children?: ReactNode }) {
  return (
    <div className={game} data-live>
      <div className={instead}>{messages}</div>
      <h1 className={heading}><DayName title={title} /></h1>
      {alone ? null : <div className={advance}>{children}</div>}
    </div>
  );
}

export interface PlayHeaderProps {
  readonly title: string;
  /** Share of the grid played so far, in percent; absent in a race, whose track says it. */
  readonly progress?: number;
  readonly time: ReactNode;
  readonly messages?: ReactNode;
  readonly assist?: ReactNode;
  /** In a shared game, they take the place of the title and of the help. */
  readonly players?: ReactNode;
  /** Once a race is won, takes the place of the clock. */
  readonly onResults?: () => void;
  readonly onBack: () => void;
  /** Present in a shared game that still has a free seat. */
  readonly onInvite?: () => void;
  readonly soundStore?: SoundStore;
  readonly displayStore?: DisplayStore;
  readonly onReport?: () => void;
  readonly reportsGrid?: boolean;
  readonly onCorrect?: () => void;
  readonly actions?: readonly GameAction[];
}

/** The way back, what is being played and how far it is; a computer shows all but the first beside the grid. */
export function PlayHeader({ title, progress, time, messages, assist, players, onResults, onBack, onInvite, soundStore, displayStore, onReport, reportsGrid, onCorrect, actions }: PlayHeaderProps) {
  const isDesktop = useIsDesktop();
  if (isDesktop) return <PlayBar onBack={onBack} />;
  const advancement = progress === undefined ? null : (
    <span className={track} role="progressbar" aria-label={t('play.aria.progress')} aria-valuenow={progress} aria-valuemin={0} aria-valuemax={100}>
      <span className={done} style={{ width: `${progress}%` }} />
    </span>
  );
  return (
    <PlayBar onBack={onBack}>
      {players ? (
        <>
          <h1 className={unseen}>{title}</h1>
          <div className={crowd}><div className={instead}>{messages}</div>{players}</div>
          {onResults ? (
            <button type="button" className={cx(headerButton, focusable)} onClick={onResults} aria-label={t('v2.multiplayer.race.seeResult')}><Trophy size={22} weight="fill" aria-hidden="true" /></button>
          ) : <div className={clock}>{time}{advancement}</div>}
        </>
      ) : (
        <>
          <PlayTitle title={title} messages={messages}>{advancement}{time}</PlayTitle>
          {assist}
        </>
      )}
      <GameMenu soundStore={soundStore} displayStore={displayStore} onInvite={onInvite} onReport={onReport} reportsGrid={reportsGrid} onCorrect={onCorrect} actions={actions} />
    </PlayBar>
  );
}
