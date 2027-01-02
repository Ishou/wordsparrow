// `/signalements` lazy half — maintainer triage queue, admin:signalements-gated (ADR-0079 + ADR-0103 + ADR-0108).
// Each tab is its own route so F5 / deep-links land on the right view (mirrors the /grilles per-tab routes).

import { createLazyRoute } from '@tanstack/react-router';
import { css } from 'styled-system/css';
import { SignalementHistory } from '@/ui/components/signalements/SignalementHistory';
import { ReportsScreen } from '@/ui/moderation/ReportsScreen';
import { AppShell } from '@/ui/v2/AppShell';
import { BackHeader } from '@/ui/v2/BackHeader';
import { GateLoadingScreen } from '@/ui/v2/GateLoadingScreen';
import { NotFoundScreen } from '@/ui/v2/NotFoundScreen';
import { useCapabilityGate } from '@/ui/v2/useCapabilityGate';
import { t } from '@/ui/i18n';
import { Route as RootRoute } from './__root';

const title = css({ fontFamily: 'wsDisplay', fontWeight: 'semibold', fontSize: '26px', lineHeight: '1.1', color: 'ws.jadeInk', margin: '0 0 16px' });

export type SignalementsOnglet = 'a-traiter' | 'historique';

function SignalementsPage({ onglet }: { readonly onglet: SignalementsOnglet }) {
  const { surveyClient, correctionClient } = RootRoute.useRouteContext();
  if (!surveyClient) return <NotFoundScreen />;
  if (onglet === 'a-traiter') return <ReportsScreen surveyClient={surveyClient} correctionClient={correctionClient} />;
  return (
    <AppShell variant="flow" topBar={<BackHeader to="/signalements" />} backTo="/signalements">
      <h1 className={title}>{t('reports.history')}</h1>
      <SignalementHistory surveyClient={surveyClient} correctionClient={correctionClient} />
    </AppShell>
  );
}

// Render-only gate; the grid/survey servers enforce admin:signalements. Nothing signalement-specific renders until `allowed`: `loading` shows a neutral loader and `denied` renders the standard 404, so the route's existence never leaks.
export function SignalementsScreen({ onglet }: { readonly onglet: SignalementsOnglet }) {
  const gate = useCapabilityGate('admin:signalements');
  if (gate === 'loading') return <GateLoadingScreen backTo="/" />;
  if (gate === 'denied') return <NotFoundScreen />;
  return <SignalementsPage onglet={onglet} />;
}

export const Route = createLazyRoute('/signalements')({
  component: () => <SignalementsScreen onglet="a-traiter" />,
});

export const HistoriqueRoute = createLazyRoute('/signalements/historique')({
  component: () => <SignalementsScreen onglet="historique" />,
});
