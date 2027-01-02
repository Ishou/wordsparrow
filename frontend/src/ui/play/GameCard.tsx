import { useState, type ReactNode } from 'react';
import { Link } from '@tanstack/react-router';
import { Flag, PencilSimple, Question, SpeakerHigh, SpeakerSlash } from '@phosphor-icons/react';
import { css, cx } from 'styled-system/css';
import type { DisplayStore } from '@/application/session/DisplayStore';
import type { SoundStore } from '@/application/session/SoundStore';
import { focusable } from '@/ui/home/homeStyles';
import { t } from '@/ui/i18n';
import { GameMenu, type GameAction } from './GameMenu';

const card = css({ display: 'flex', flexDirection: 'column', gap: '14px', padding: '18px 20px 12px', borderRadius: 'wsPlaySheet', bg: 'ws.surface', color: 'ws.text', fontFamily: 'wsUi', boxShadow: 'wsSidePanel' });
const head = css({ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', gap: '12px' });
const heading = css({ margin: 0, minWidth: 0, overflowWrap: 'anywhere', fontFamily: 'wsDisplay', fontSize: '19px', fontWeight: 'semibold', lineHeight: '23px' });
const clock = css({ marginLeft: 'auto', fontSize: '17px' });
const advance = css({ display: 'flex', alignItems: 'center', gap: '12px', fontSize: '15px', fontWeight: 'black', fontVariantNumeric: 'tabular-nums' });
const track = css({ flex: 1, height: '8px', borderRadius: '3px', overflow: 'hidden', bg: 'ws.cell', boxShadow: 'inset 0 0 0 1px token(colors.ws.controlLine)', _strongContrast: { outline: '2px solid token(colors.ws.controlLine)' }, '@media (forced-colors: active)': { outline: '1px solid CanvasText' } });
const done = css({ display: 'block', height: '100%', borderRadius: '3px', bg: 'ws.cellAction', '@media (forced-colors: active)': { forcedColorAdjust: 'none', bg: 'Highlight' } });
const tools = css({ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginInline: '-6px' });
const tool = css({ display: 'flex', alignItems: 'center', gap: '6px', minHeight: '44px', paddingInline: '6px', border: 0, borderRadius: 'wsControlSmall', bg: 'transparent', color: 'inherit', fontFamily: 'inherit', fontSize: '14px', fontWeight: 'black', textDecoration: 'none', cursor: 'pointer' });

function SoundTool({ store }: { readonly store: SoundStore }) {
  const [on, setOn] = useState(() => store.load());
  const Icon = on ? SpeakerHigh : SpeakerSlash;
  const change = () => {
    store.set(!on);
    setOn(!on);
  };
  return <button type="button" className={cx(tool, focusable)} aria-pressed={on} onClick={change}><Icon size={18} weight="bold" aria-hidden="true" />{t('v2.reglages.sound.label')}</button>;
}

export interface GameCardProps {
  readonly title: string;
  /** Absent in a race, where the lanes say it. */
  readonly progress?: number;
  readonly time: ReactNode;
  readonly soundStore?: SoundStore;
  readonly displayStore?: DisplayStore;
  readonly onReport?: () => void;
  readonly onCorrect?: () => void;
  readonly zoom: ReactNode;
  readonly actions?: readonly GameAction[];
  readonly children?: ReactNode;
}

/** On a computer, everything about the game that is not the grid nor the clue. */
export function GameCard({ title, progress, time, soundStore, displayStore, onReport, onCorrect, zoom, actions, children }: GameCardProps) {
  return (
    <div className={card}>
      <div className={head}>
        <h1 className={heading}>{title}</h1>
        <span className={clock}>{time}</span>
        {actions?.length || displayStore ? <GameMenu displayStore={displayStore} actions={actions} onCard /> : null}
      </div>
      {progress === undefined ? null : <div className={advance}>
        <span className={track} role="progressbar" aria-label={t('play.aria.progress')} aria-valuenow={progress} aria-valuemin={0} aria-valuemax={100}>
          <span className={done} style={{ width: `${progress}%` }} />
        </span>
        <span aria-hidden="true">{progress} %</span>
      </div>}
      {children}
      <div className={tools}>
        {soundStore ? <SoundTool store={soundStore} /> : null}
        {onReport ? <button type="button" className={cx(tool, focusable)} onClick={onReport}><Flag size={18} weight="bold" aria-hidden="true" />{t('signalement.trigger')}</button> : null}
        {onCorrect ? <button type="button" className={cx(tool, focusable)} onClick={onCorrect}><PencilSimple size={18} weight="bold" aria-hidden="true" />{t('reports.correct')}</button> : null}
        <Link to="/aide" className={cx(tool, focusable)}><Question size={18} weight="bold" aria-hidden="true" />{t('play.card.help')}</Link>
        {zoom}
      </div>
    </div>
  );
}
