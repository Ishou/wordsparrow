import { useRef } from 'react';
import { ClockCounterClockwise } from '@phosphor-icons/react';
import { css, cx } from 'styled-system/css';
import type { GridModeration } from '@/application';
import type { CorrectionClient } from '@/application/correction';
import type { SurveyClient } from '@/application/survey';
import { t } from '@/ui/i18n';
import { SkyPage } from '@/ui/page/SkyPage';
import { settingsCard, SettingsRow } from '@/ui/player/SettingsRow';
import { ClueCard } from './ClueCard';
import { GridByLink } from './GridByLink';
import { GridCard } from './GridCard';
import { Nothing, ReportList, useLoaded } from './ReportList';
import { byClue } from './reportsModel';
import { afterGrids, sections } from './reportStyles';

const links = css({ margin: '0 -3px', lg: { maxWidth: '520px' } });

export interface ReportsScreenProps {
  readonly surveyClient: SurveyClient;
  readonly correctionClient?: CorrectionClient;
  readonly gridModeration?: GridModeration;
}

/** All that waits for a decision of the maintainer. */
export function ReportsScreen({ surveyClient, correctionClient, gridModeration }: ReportsScreenProps) {
  const rows = useRef<HTMLUListElement>(null);
  const grids = useLoaded(async () => (await gridModeration?.reported()) ?? []);
  const clues = useLoaded(() => surveyClient.listSignalements().then(byClue));
  return (
    <SkyPage title={t('reports.title')} backTo="/reglages" wide>
      <div className={sections}>
        {clues.items.length === 0 && grids.items.length === 0 ? <Nothing>{t('reports.none')}</Nothing> : null}
        <ReportList name={t('reports.grids')} loaded={grids} keyOf={({ id }) => id}>{(grid) => <GridCard grid={grid} moderation={gridModeration!} />}</ReportList>
        <div className={afterGrids} hidden={grids.items === 'loading'}><ReportList name={t('reports.clues')} loaded={clues} keyOf={({ key }) => key}>{(reported) => <ClueCard reported={reported} surveyClient={surveyClient} correctionClient={correctionClient} />}</ReportList></div>
        <ul ref={rows} className={cx(settingsCard, links)}>
          <SettingsRow icon={ClockCounterClockwise} tone="sable" label={t('reports.history')} to="/signalements/historique" />
          {gridModeration ? <GridByLink moderation={gridModeration} row={() => rows.current?.querySelector('button') ?? null} /> : null}
        </ul>
      </div>
    </SkyPage>
  );
}
