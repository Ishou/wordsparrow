import { ChartBar } from '@phosphor-icons/react';
import { css } from 'styled-system/css';
import type { AudienceChoice } from '@/application/analytics';
import { t } from '@/ui/i18n';
import { RowFace } from '@/ui/player/SettingsRow';
import { SwitchRow } from '@/ui/player/SwitchRow';

const line = css({ marginTop: '10px', borderBlock: '1px solid token(colors.ws.line)' });
const fixed = css({ display: 'flex', alignItems: 'center', gap: '14px', minHeight: '64px', padding: '8px 0' });

/** Objecting to the audience measurement, where the page explains it (ADR-0131 §2). */
export function AudienceSwitch({ choice }: { readonly choice: AudienceChoice }) {
  const face = { icon: ChartBar, tone: 'ciel', label: t('v2.confidentialite.mesure.switch') } as const;
  return (
    <div className={line}>
      {choice.refusedByBrowser
        ? <div className={fixed}><RowFace {...face} sub={t('v2.confidentialite.mesure.switch.refused')} /></div>
        : <SwitchRow {...face} store={choice} sub={t('v2.confidentialite.mesure.switch.sub')} />}
    </div>
  );
}
