// `/signalements` lazy half — maintainer triage queue, admin:signalements-gated (ADR-0079 + ADR-0103 + ADR-0108).
// The history is its own route, so that F5 and links land on it.

import { createLazyRoute } from '@tanstack/react-router';
import { HandledScreen } from '@/ui/moderation/HandledScreen';
import { ReportsScreen } from '@/ui/moderation/ReportsScreen';
import { GateLoadingScreen } from '@/ui/v2/GateLoadingScreen';
import { NotFoundScreen } from '@/ui/v2/NotFoundScreen';
import { useCapabilityGate } from '@/ui/v2/useCapabilityGate';
import { Route as RootRoute } from './__root';

export type SignalementsOnglet = 'a-traiter' | 'historique';

function SignalementsPage({ onglet }: { readonly onglet: SignalementsOnglet }) {
  const { surveyClient, correctionClient, gridModeration } = RootRoute.useRouteContext();
  if (!surveyClient) return <NotFoundScreen />;
  const Screen = onglet === 'a-traiter' ? ReportsScreen : HandledScreen;
  return <Screen surveyClient={surveyClient} correctionClient={correctionClient} gridModeration={gridModeration} />;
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
