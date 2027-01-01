import { useEffect, useId } from 'react';
import { Trophy } from '@phosphor-icons/react';
import { css, cx } from 'styled-system/css';
import type { DisplayStore } from '@/application/session/DisplayStore';
import type { SoundStore } from '@/application/session/SoundStore';
import type { SurveyClient } from '@/application/survey';
import type { Player, SessionId } from '@/domain/game';
import { focusable } from '@/ui/home/homeStyles';
import { t, type MessageKey } from '@/ui/i18n';
import { button, onSky } from '@/ui/page/pageStyles';
import { leaveGrid } from '@/ui/components/grid/leaveGrid';
import { LiveCoopScreen, type LiveCoopScreenProps } from './LiveCoopScreen';

/** A finished game as it was when its player went back to see it: what comes next does not touch it. */
export interface GridSeenAgain extends Pick<LiveCoopScreenProps, 'puzzle' | 'startedAt' | 'frozenAtMs' | 'standings' | 'players' | 'lockedPositions'> {
  readonly entries: LiveCoopScreenProps['initialEntries'];
}

export type WhatFollowed = 'game' | 'race' | 'salon' | null;

const NEWS: Record<Exclude<WhatFollowed, null>, readonly [MessageKey, MessageKey]> = {
  game: ['v2.multiplayer.finished.nextGame', 'v2.multiplayer.finished.join'],
  race: ['v2.multiplayer.finished.nextRace', 'v2.multiplayer.finished.join'],
  salon: ['v2.multiplayer.finished.salon', 'v2.multiplayer.finished.goToSalon'],
};

const foot = css({ flex: 1, minWidth: 0, display: 'flex', alignItems: 'center' });
// Empty, it stays there: a region that comes with its words is not read out.
const line = css({ flex: 1, minWidth: 0, margin: 0, paddingInline: '4px 12px', fontFamily: 'wsUi', fontSize: '15px', fontWeight: 'bold', lineHeight: '18px', textWrap: 'balance', color: 'ws.skyText', '@media (max-width: 1023.98px), (pointer: coarse)': { color: 'ws.groundText' }, _empty: { flex: 'none', padding: 0 } });
const way = css({ flex: 'none', '&&': { width: 'auto' } });
const alone = css({ flex: 1 });

const NOBODY: ReadonlyMap<SessionId, Player> = new Map();
const nothing = () => {};
const silence = () => nothing;

/** The whole grid of a finished game, to read at leisure even once the others have gone on. */
export function FinishedGrid({ grid: { entries, ...game }, followed, sessionId, currentPlayerId, onBack, soundStore, displayStore, surveyClient }: {
  readonly grid: GridSeenAgain;
  /** What the others went on to, if they did. */
  readonly followed: WhatFollowed;
  /** To where the game is now. */
  readonly onBack: () => void;
  readonly soundStore?: SoundStore;
  readonly displayStore?: DisplayStore;
  readonly surveyClient?: SurveyClient;
} & Pick<LiveCoopScreenProps, 'sessionId' | 'currentPlayerId'>) {
  const newsId = useId();
  // The button that opened it is gone, and no cell of a finished grid is in hand.
  useEffect(leaveGrid, []);
  return (
    <LiveCoopScreen
      {...game}
      initialEntries={entries}
      isCompleted
      sessionId={sessionId}
      currentPlayerId={currentPlayerId}
      playersBySessionId={NOBODY}
      onCellChange={nothing}
      onLocalFocusChange={nothing}
      subscribeToRemoteCellUpdates={silence}
      subscribeToRemotePresence={silence}
      onLeave={onBack}
      soundStore={soundStore}
      displayStore={displayStore}
      surveyClient={surveyClient}
      results={
        <div className={foot}>
          <p id={newsId} role="status" className={line}>{followed ? t(NEWS[followed][0]) : ''}</p>
          {/* The same button before and after: whoever is on it stays there. */}
          <button type="button" className={cx(button, onSky, focusable, way, !followed && alone)} onClick={onBack} aria-describedby={followed ? newsId : undefined}>
            {followed ? t(NEWS[followed][1]) : <><Trophy size={20} weight="fill" aria-hidden="true" />{t('play.results.cta')}</>}
          </button>
        </div>
      }
    />
  );
}
