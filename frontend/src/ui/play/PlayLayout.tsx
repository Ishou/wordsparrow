import { useState, type ReactNode } from 'react';
import { UserPlus } from '@phosphor-icons/react';
import { css, cx } from 'styled-system/css';
import type { SoundStore } from '@/application/session/SoundStore';
import type { ReportSurface, SurveyClient } from '@/application/survey';
import { ReportClueSheet } from '@/ui/components/grid/ReportClueSheet';
import { t } from '@/ui/i18n';
import { useIsDesktop } from '@/ui/lib/useIsDesktop';
import { button, quiet } from '@/ui/page/pageStyles';
import { AppShell } from '@/ui/v2/AppShell';
import { ClueCard, type ClueCardProps } from './ClueCard';
import { GameCard } from './GameCard';
import { Keyboard, type KeyboardProps } from './Keyboard';
import { PlayHeader } from './PlayHeader';
import { ZoomToggle, type ZoomProps } from './ZoomToggle';

const area = css({ flex: 1, minHeight: 0, display: 'flex', flexDirection: 'column', '@media (min-width: 1024px) and (pointer: fine)': { flexDirection: 'row', gap: '24px', padding: '0 24px 20px', xl: { gap: '48px', paddingInline: '48px' } } });
// Under the grid on phones, beside it on computers, but before it for Tab, which stays in there once it gets in.
const side = css({
  order: 1, position: 'relative', zIndex: 3, flex: 'none', display: 'flex', flexDirection: 'column', gap: '8px', width: '100%', maxWidth: '520px', marginInline: 'auto', padding: '8px 10px calc(env(safe-area-inset-bottom) + 8px)',
  '@media (min-width: 1024px) and (pointer: fine)': { gap: '12px', width: '310px', maxWidth: 'none', marginInline: 0, marginBlock: 'auto', padding: 0, xl: { width: '342px' } },
});
// On a touch screen the keys follow the grid, or a screen reader would cross the whole alphabet to reach it.
const underGrid = css({ order: 1, position: 'relative', zIndex: 3, flex: 'none', width: '100%', maxWidth: '520px', marginInline: 'auto', padding: '0 10px calc(env(safe-area-inset-bottom) + 8px)' });
const beforeKeys = css({ paddingBottom: '8px' });
// The keys are gone with the last letter, but not the way to look at the grid from near or far.
const ended = css({ display: 'flex', alignItems: 'center', gap: '10px' });
// Out of flow so a message never resizes the grid.
const above = css({ position: 'absolute', left: 0, right: 0, bottom: 'calc(100% + 4px)', zIndex: 1, display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '4px', pointerEvents: 'none' });

export interface PlayLayoutProps {
  readonly title: string;
  /** Share of the grid played so far, in percent. */
  readonly progress: number;
  readonly time: ReactNode;
  readonly onBack: () => void;
  readonly onInvite?: () => void;
  readonly soundStore?: SoundStore;
  readonly report: { readonly client?: SurveyClient; readonly surface: ReportSurface; readonly puzzleId: string };
  /** In place of the report of a clue, where another player wrote them. */
  readonly onReportGrid?: () => void;
  readonly clue?: ClueCardProps;
  readonly assist?: ReactNode;
  readonly players?: ReactNode;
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
export function PlayLayout({ title, progress, time, onBack, onInvite, soundStore, report, onReportGrid, clue, assist, players, messages, notice, zoom, keys, results, over, board }: PlayLayoutProps) {
  const isDesktop = useIsDesktop();
  const [reporting, setReporting] = useState(false);
  const onReport = onReportGrid ?? (report.client && clue ? () => setReporting(true) : undefined);
  const zoomToggle = zoom ? <ZoomToggle {...zoom} /> : null;
  const touchKeys = !isDesktop && keys ? <Keyboard {...keys} zoom={zoom} /> : null;
  return (
    <AppShell
      variant="overlay"
      topBar={
        <PlayHeader title={title} progress={progress} time={time} messages={messages} assist={assist} players={players} onBack={onBack} onInvite={onInvite} soundStore={soundStore} onReport={onReport} reportsGrid={onReportGrid !== undefined} />
      }
    >
      {over}
      <div className={area}>
        <div className={cx(side, touchKeys && beforeKeys)}>
          {isDesktop ? <div className={above}>{messages}{notice}</div> : notice}
          {clue ? <ClueCard {...clue} /> : null}
          {isDesktop ? (
            <GameCard title={title} progress={progress} time={time} soundStore={soundStore} onReport={onReport} zoom={zoomToggle}>
              {players}
              {assist}
              {onInvite ? <button type="button" className={cx(button, quiet)} onClick={onInvite}><UserPlus size={20} weight="bold" aria-hidden="true" />{t('grids.games.invite')}</button> : null}
            </GameCard>
          ) : null}
          {isDesktop ? keys ? null : results : touchKeys ? null : <div className={ended}>{zoomToggle}{results}</div>}
        </div>
        {board}
        {touchKeys ? <div className={underGrid}>{touchKeys}</div> : null}
      </div>
      {report.client && clue ? <ReportClueSheet open={reporting} onOpenChange={setReporting} surveyClient={report.client} surface={report.surface} clueText={clue.clue.text} puzzleId={report.puzzleId} /> : null}
    </AppShell>
  );
}
