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
import { PlayHeader } from './PlayHeader';
import { ZoomToggle } from './ZoomToggle';

const area = css({ flex: 1, minHeight: 0, display: 'flex', flexDirection: 'column', '@media (min-width: 1024px) and (pointer: fine)': { flexDirection: 'row', gap: '24px', padding: '0 24px 20px', xl: { gap: '48px', paddingInline: '48px' } } });
const roster = css({ position: 'relative', zIndex: 3, padding: '8px 14px 0' });
// Phones: under the grid, one column on tablets. Computers: beside it.
const side = css({
  position: 'relative', zIndex: 3, flex: 'none', display: 'flex', flexDirection: 'column', gap: '12px', width: '100%', maxWidth: '520px', marginInline: 'auto', padding: '0 10px calc(env(safe-area-inset-bottom) + 14px)',
  '@media (min-width: 1024px) and (pointer: fine)': { width: '310px', maxWidth: 'none', marginInline: 0, marginBlock: 'auto', padding: 0, xl: { width: '342px' } },
});
const tools = css({ display: 'flex', alignItems: 'center', gap: '8px', minHeight: '44px', paddingInline: '4px' });
// Out of flow so a message never resizes the grid; on a phone it stands between the buttons, and grows downwards, off the grid too.
const between = css({ position: 'relative', flex: 1, alignSelf: 'stretch' });
const inBetween = css({ position: 'absolute', inset: 0, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'safe center', gap: '4px', pointerEvents: 'none' });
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
  readonly clue?: ClueCardProps;
  readonly assist?: ReactNode;
  readonly players?: ReactNode;
  readonly messages?: ReactNode;
  readonly zoom: { readonly whole: boolean; readonly onToggle: () => void };
  /** The keyboard, or what replaces it once the grid is done. */
  readonly keys?: ReactNode;
  /** What covers the whole screen, or floats over it. */
  readonly over?: ReactNode;
  readonly board: ReactNode;
}

/** The play screen, alone or together: the grid first, and the rest under it or beside it. */
export function PlayLayout({ title, progress, time, onBack, onInvite, soundStore, report, clue, assist, players, messages, zoom, keys, over, board }: PlayLayoutProps) {
  const isDesktop = useIsDesktop();
  const [reporting, setReporting] = useState(false);
  const onReport = report.client && clue ? () => setReporting(true) : undefined;
  const zoomToggle = <ZoomToggle {...zoom} />;
  return (
    <AppShell
      variant="overlay"
      topBar={
        <>
          <PlayHeader title={title} progress={progress} time={time} onBack={onBack} onInvite={onInvite} soundStore={soundStore} onReport={onReport} />
          {players && !isDesktop ? <div className={roster}>{players}</div> : null}
        </>
      }
    >
      <div className={area}>
        {board}
        <div className={side}>
          {isDesktop ? <div className={above}>{messages}</div> : <div className={tools}>{assist}<div className={between}><div className={inBetween}>{messages}</div></div>{zoomToggle}</div>}
          {clue ? <ClueCard {...clue} /> : null}
          {isDesktop ? (
            <GameCard title={title} progress={progress} time={time} soundStore={soundStore} onReport={onReport} zoom={zoomToggle}>
              {players}
              {assist}
              {onInvite ? <button type="button" className={cx(button, quiet)} onClick={onInvite}><UserPlus size={20} weight="bold" aria-hidden="true" />{t('grids.games.invite')}</button> : null}
            </GameCard>
          ) : null}
          {keys}
        </div>
      </div>
      {report.client && clue ? <ReportClueSheet open={reporting} onOpenChange={setReporting} surveyClient={report.client} surface={report.surface} clueText={clue.clue.text} puzzleId={report.puzzleId} /> : null}
      {over}
    </AppShell>
  );
}
