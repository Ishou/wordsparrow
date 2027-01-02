import { useState, type ReactNode } from 'react';
import { Trophy, UserPlus } from '@phosphor-icons/react';
import { css, cx } from 'styled-system/css';
import type { DisplayStore } from '@/application/session/DisplayStore';
import type { SoundStore } from '@/application/session/SoundStore';
import type { ReportSurface, SurveyClient } from '@/application/survey';
import { ReportClueSheet } from '@/ui/components/grid/ReportClueSheet';
import { t } from '@/ui/i18n';
import { useThumbKeys } from '@/ui/lib/display';
import { useIsDesktop, useMouseFirst } from '@/ui/lib/useIsDesktop';
import { button, quiet } from '@/ui/page/pageStyles';
import { AppShell } from '@/ui/v2/AppShell';
import { Crest } from './Crest';
import { ClueCard, type ClueCardProps } from './ClueCard';
import { GameCard } from './GameCard';
import type { GameAction } from './GameMenu';
import { Keyboard, type KeyboardProps } from './Keyboard';
import { PlayHeader } from './PlayHeader';
import { ZoomToggle, type ZoomProps } from './ZoomToggle';

// Under the header, all that is not the grid lies on a dark sheet; a computer keeps the sky.
const area = css({ '@media (max-width: 1023.98px), (pointer: coarse)': { position: 'relative', bg: 'ws.groundMid', '--focus-here': 'token(colors.ws.groundFocus)' }, flex: 1, minHeight: 0, display: 'flex', flexDirection: 'column', '@media (pointer: fine) and (max-width: 1023.98px)': { flexShrink: 0, minHeight: 'min-content' }, '@media (min-width: 1024px) and (pointer: fine)': { flexDirection: 'row', gap: '24px', padding: '0 24px 20px', xl: { gap: '48px', paddingInline: '48px' } },
  // In large letters the keys take the width of a tablet laid down, so the clue leaves their place to the grid.
  _largeText: { _lyingTablet: { display: 'grid', gridTemplateColumns: 'minmax(0, 1fr) 340px', gridTemplateRows: 'minmax(0, 1fr) auto' } },
  // Under the thumbs, the clue goes over the left half and the grid between the two.
  _thumbKeys: { '--half': 'min(300px, 37vw)', _lyingTablet: { '--half': 'clamp(226px, 24.5vw, 290px)', position: 'relative', display: 'grid', gridTemplateColumns: 'calc(var(--half) + 20px) minmax(0, 1fr) calc(var(--half) + 20px)', gridTemplateRows: 'minmax(0, 1fr) auto' } },
  // The keys as wide as on a phone held upright, but never more than half.
  _lying: { '--beside-grid': 'min(50%, 390px)', position: 'relative', display: 'grid', gridTemplateColumns: 'minmax(0, 1fr) var(--beside-grid)', gridTemplateRows: 'auto minmax(0, 1fr)' },
});
// Under the grid on phones, beside it on computers, but before it for Tab, which stays in there once it gets in.
const side = css({
  order: 1, position: 'relative', zIndex: 3, flex: 'none', display: 'flex', flexDirection: 'column', gap: '8px', width: '100%', maxWidth: '520px', marginInline: 'auto', padding: '8px 10px calc(env(safe-area-inset-bottom) + 8px)',
  // Where the page scrolls, the clue stays in view.
  '@media (pointer: fine) and (max-width: 1023.98px)': { position: 'sticky', bottom: 0 },
  '@media (min-width: 1024px) and (pointer: fine)': { gap: '12px', width: '310px', maxWidth: 'none', maxHeight: '100%', marginInline: 0, marginBlock: 'auto', padding: 0, xl: { width: '342px' } },
  _largeText: { maxWidth: '1000px', _lyingTablet: { gridColumn: 2, gridRow: 1, alignSelf: 'center' }, '@media (min-width: 1024px) and (pointer: fine)': { width: '380px', xl: { width: '430px' } } },
  // `static` leaves what is said over the foot of the grid to the whole area.
  _thumbKeys: { _lyingTablet: { gridColumn: 1, gridRow: 1, alignSelf: 'start', position: 'static' } },
  _lying: { gridColumn: 2, gridRow: 1, position: 'static', maxWidth: 'none', paddingBlock: '4px 0' },
});
// On a touch screen the keys follow the grid, or a screen reader would cross the whole alphabet to reach it.
const underGrid = css({
  order: 1, position: 'relative', zIndex: 3, flex: 'none', width: '100%', maxWidth: '520px', marginInline: 'auto', padding: '0 10px calc(env(safe-area-inset-bottom) + 8px)', _lying: { gridColumn: 2, gridRow: 2, alignSelf: 'end', maxWidth: 'none', paddingBottom: 'calc(env(safe-area-inset-bottom) + 6px)' },
  // The letters grow with their keys: as high as leaves the grid its rows, as wide as there is.
  _largeText: {
    '--keys': 'none', maxWidth: '1000px', '--key': '52px', '--key-letter': 'min(28px, 7.4vw)', '--thumb-key': '66px',
    _lying: { '--key-letter': '24px', '--over-keys': '180px' },
    '@media (min-width: 600px) and (min-height: 600px)': { '--key': '64px', '--key-letter': '36px' },
    _lyingTablet: { gridColumn: '1 / -1', gridRow: 2, maxWidth: '1400px', '--key': '48px', '--key-letter': '34px' },
  },
  // Nothing between the halves takes a press from the grid behind.
  _thumbKeys: { '--keys': 'none', '--key': 'var(--thumb-key, 52px)', maxWidth: 'none', pointerEvents: 'none', '& button': { pointerEvents: 'auto' }, _lyingTablet: { gridColumn: '1 / -1', gridRow: 2, '@media (max-height: 599.98px)': { '--key': '44px' } } },
});
const beforeKeys = css({ paddingBottom: '8px', _lying: { paddingBottom: 0 } });
// Beside the grid it scrolls in a low window, with room around it for the shadows and the focus rings.
const column = css({ display: 'contents', '@media (min-width: 1024px) and (pointer: fine)': { display: 'flex', flexDirection: 'column', gap: '12px', minHeight: 0, overflowY: 'auto', overscrollBehavior: 'contain', scrollbarWidth: 'thin', margin: '-14px -22px -40px', padding: '14px 22px 40px', scrollPaddingBlock: '14px 40px', '& > *': { flex: 'none' } } });
// In a race on a low screen, the lanes come first.
const inviteLater = css({ '@media (max-height: 760px)': { display: 'none' } });
// The keys are gone with the last letter, but not the way to look at the grid from near or far.
const ended = css({ display: 'flex', alignItems: 'center', gap: '10px' });
// Without the keys, the button that changes view stands beside the clue.
const clueRow = css({ display: 'flex', alignItems: 'center', gap: '10px', '& > :first-child': { flex: 1, minWidth: 0 } });
// Out of flow so a message never resizes the grid.
const above = css({ position: 'absolute', left: 0, right: 0, bottom: 'calc(100% + 4px)', zIndex: 1, display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '4px', pointerEvents: 'none' });

export interface PlayLayoutProps {
  readonly title: string;
  /** Share of the grid played so far, in percent; absent in a race. */
  readonly progress?: number;
  readonly time: ReactNode;
  readonly onBack: () => void;
  readonly onInvite?: () => void;
  /** At the end of the menu. */
  readonly actions?: readonly GameAction[];
  readonly soundStore?: SoundStore;
  readonly displayStore?: DisplayStore;
  readonly report: { readonly client?: SurveyClient; readonly surface: ReportSurface; readonly puzzleId: string };
  /** In place of the report of a clue, where another player wrote them. */
  readonly onReportGrid?: () => void;
  readonly clue?: ClueCardProps;
  readonly assist?: ReactNode;
  readonly players?: ReactNode;
  /** Present once a race is won, for a player still on their grid. */
  readonly onResults?: () => void;
  readonly messages?: ReactNode;
  /** A few words over the foot of the grid (see useNotice). */
  readonly notice?: ReactNode;
  /** Absent when the whole grid is readable as it is. */
  readonly zoom?: ZoomProps;
  /** What the on-screen keys do, until the grid is done. */
  readonly keys?: Omit<KeyboardProps, 'zoom'>;
  /** What stands in place of the keys once the grid is done. */
  readonly results?: ReactNode;
  /** What covers the whole screen, or floats over it; before the grid, where Tab stops. */
  readonly over?: ReactNode;
  readonly board: ReactNode;
}

/** The play screen, alone or together: the grid first, and the rest under it or beside it. */
export function PlayLayout({ title, progress, time, onBack, onInvite, actions, soundStore, displayStore, report, onReportGrid, clue, assist, players, onResults, messages, notice, zoom, keys, results, over, board }: PlayLayoutProps) {
  const isDesktop = useIsDesktop();
  const mouseFirst = useMouseFirst();
  const thumbKeys = useThumbKeys();
  const [reporting, setReporting] = useState(false);
  const onReport = onReportGrid ?? (report.client && clue ? () => setReporting(true) : undefined);
  const zoomToggle = zoom ? <ZoomToggle {...zoom} /> : null;
  const touchKeys = !mouseFirst && keys ? <Keyboard {...keys} zoom={zoom} split={thumbKeys} /> : null;
  const besideClue = mouseFirst && !isDesktop && clue !== undefined && zoomToggle !== null;
  const card = clue ? <ClueCard {...clue} /> : null;
  return (
    <AppShell
      variant="overlay"
      topBar={
        <PlayHeader title={title} progress={progress} time={time} messages={messages} assist={assist} players={players} onResults={onResults} onBack={onBack} onInvite={onInvite} soundStore={soundStore} displayStore={displayStore} onReport={onReport} reportsGrid={onReportGrid !== undefined} onCorrect={clue?.onCorrect} actions={actions} />
      }
    >
      {over}
      <div className={area}>
        <Crest of="board" />
        <div className={cx(side, touchKeys && beforeKeys)} data-over-grid="">
          <Crest of="ground" />
          {isDesktop ? <div className={above}>{messages}{notice}</div> : notice}
          <div className={column}>
            {besideClue ? <div className={clueRow}>{card}{zoomToggle}</div> : card}
            {isDesktop ? (
              <GameCard title={title} progress={progress} time={time} soundStore={soundStore} displayStore={displayStore} onReport={onReport} onCorrect={clue?.onCorrect} zoom={zoomToggle} actions={actions}>
                {players}
                {assist}
                {onResults ? <button type="button" className={cx(button, quiet)} onClick={onResults}><Trophy size={20} weight="fill" aria-hidden="true" />{t('v2.multiplayer.race.seeResult')}</button> : null}
                {onInvite ? <button type="button" className={cx(button, quiet, progress === undefined && inviteLater)} onClick={onInvite}><UserPlus size={20} weight="bold" aria-hidden="true" />{t('grids.games.invite')}</button> : null}
              </GameCard>
            ) : null}
            {keys ? null : isDesktop ? results : <div className={ended}>{besideClue ? null : zoomToggle}{results}</div>}
          </div>
        </div>
        {board}
        {touchKeys ? <div className={underGrid}>{touchKeys}</div> : null}
      </div>
      {report.client && clue ? <ReportClueSheet open={reporting} onOpenChange={setReporting} surveyClient={report.client} surface={report.surface} clueText={clue.clue.text} puzzleId={report.puzzleId} /> : null}
    </AppShell>
  );
}
