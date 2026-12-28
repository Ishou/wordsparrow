import type { ReactNode } from 'react';
import { Link } from '@tanstack/react-router';
import { ArrowLeft, UserPlus } from '@phosphor-icons/react';
import { css, cx } from 'styled-system/css';
import type { SoundStore } from '@/application/session/SoundStore';
import { Lockup } from '@/design-system';
import { focusable } from '@/ui/home/homeStyles';
import { SkyBody } from '@/ui/home/SkyBody';
import { t } from '@/ui/i18n';
import { useIsDesktop } from '@/ui/lib/useIsDesktop';
import { roundButton } from '@/ui/page/pageStyles';
import { GameMenu } from './GameMenu';

const bar = css({ position: 'relative', zIndex: 3, flex: 'none', display: 'flex', alignItems: 'center', gap: '12px', width: '100%', padding: '10px 16px 0', color: 'ws.skyText', lg: { padding: '14px 48px' } });
const brand = css({ display: 'inline-flex', alignItems: 'center', minHeight: '44px', marginLeft: '-8px', marginRight: 'auto', paddingInline: '8px 13px', borderRadius: '22px', textDecoration: 'none' });
const game = css({ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', gap: '3px' });
const heading = css({ margin: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', fontFamily: 'wsDisplay', fontSize: '18px', fontWeight: 'semibold', lineHeight: '22px' });
const advance = css({ display: 'flex', alignItems: 'center', gap: '10px', minHeight: '16px', fontSize: '14px', lineHeight: '16px' });
const track = css({ width: '120px', height: '6px', borderRadius: '3px', overflow: 'hidden', bg: 'rgba(255,255,255,0.7)', _dark: { bg: 'rgba(255,255,255,0.2)' } });
const done = css({ display: 'block', height: '100%', borderRadius: '3px', bg: 'ws.action' });
const clock = css({ fontSize: '16px' });

const wideSky = css({ position: 'absolute', top: '4px', right: '44px', width: '130px', height: '130px', pointerEvents: 'none' });

/** The way back and, on a computer, the logo; the same place while a grid loads and once it is there. */
export function PlayBar({ onBack, children }: { readonly onBack: () => void; readonly children?: ReactNode }) {
  const isDesktop = useIsDesktop();
  return (
    <header className={bar}>
      <button type="button" className={cx(roundButton, focusable)} onClick={onBack} aria-label={t('common.back')}>
        <ArrowLeft size={21} weight="bold" aria-hidden="true" />
      </button>
      {isDesktop ? <SkyBody now={new Date()} className={wideSky} /> : null}
      {isDesktop ? <Link to="/" className={cx(brand, focusable)} aria-label={t('home.sky.brandAria')}><Lockup tone="sky" iconSize={33} textSize={20} gap={7} /></Link> : null}
      {children}
    </header>
  );
}

/** What is being played, with room under it for how far it is. */
export function PlayTitle({ title, children }: { readonly title: string; readonly children?: ReactNode }) {
  return (
    <div className={game} data-live>
      <h1 className={heading}>{title}</h1>
      <div className={advance}>{children}</div>
    </div>
  );
}

export interface PlayHeaderProps {
  readonly title: string;
  /** Share of the grid played so far, in percent. */
  readonly progress: number;
  readonly time: ReactNode;
  readonly onBack: () => void;
  /** Present in a shared game that still has a free seat. */
  readonly onInvite?: () => void;
  readonly soundStore?: SoundStore;
  readonly onReport?: () => void;
}

/** The way back, what is being played and how far it is; a computer shows all but the first beside the grid. */
export function PlayHeader({ title, progress, time, onBack, onInvite, soundStore, onReport }: PlayHeaderProps) {
  const isDesktop = useIsDesktop();
  if (isDesktop) return <PlayBar onBack={onBack} />;
  return (
    <PlayBar onBack={onBack}>
      <PlayTitle title={title}>
        <span className={track} role="progressbar" aria-label={t('play.aria.progress')} aria-valuenow={progress} aria-valuemin={0} aria-valuemax={100}>
          <span className={done} style={{ width: `${progress}%` }} />
        </span>
        {onInvite ? time : null}
      </PlayTitle>
      {onInvite ? null : <span className={clock}>{time}</span>}
      {onInvite ? (
        <button type="button" className={cx(roundButton, focusable)} onClick={onInvite} aria-label={t('grids.games.invite')}>
          <UserPlus size={21} weight="bold" aria-hidden="true" />
        </button>
      ) : null}
      <GameMenu soundStore={soundStore} onReport={onReport} />
    </PlayBar>
  );
}
