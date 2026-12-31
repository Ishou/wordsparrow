import { createRouter } from '@tanstack/react-router';
import { watchPages } from './lib/pageMoves';
import type { AppRouterContext } from './routes/__root';
import { Route as RootRoute } from './routes/__root';
import { Route as AppLayoutRoute } from './routes/app-layout';
import { Route as IndexRoute } from './routes/index';
import { Route as PlayRoute } from './routes/play';
import { Route as FinishRoute } from './routes/finish';
import { TabsRoute as GrillesTabsRoute, Route as GrillesRoute, AFinirRoute as GrillesAFinirRoute, EnCoursRoute as GrillesEnCoursRoute, MultijoueurRoute as GrillesMultijoueurRoute } from './routes/grilles';
import { Route as APlusieursRoute } from './routes/a-plusieurs';
import { Route as SurMesureRoute } from './routes/sur-mesure';
import { Route as CreerRoute } from './routes/creer';
import { MadeGridRoute, MyGridsRoute } from './routes/mes-grilles';
import { Route as PourToiRoute } from './routes/pour-toi.$puzzleId';
import { NumberRoute as PapierRoute, Route as PapierGridRoute } from './routes/papier';
import { Route as ReglagesRoute } from './routes/reglages';
import { Route as AideRoute } from './routes/aide';
import { Route as CompteRoute } from './routes/compte';
import { Route as ConnexionRoute } from './routes/connexion';
import { Route as AbonnementRoute } from './routes/abonnement';
import { Route as AbonnementSuccesRoute } from './routes/abonnement.succes';
import { Route as AbonnementAnnuleRoute } from './routes/abonnement.annule';
import { Route as ConfidentialiteRoute } from './routes/confidentialite';
import { Route as MentionsLegalesRoute } from './routes/mentions-legales';
import { Route as ConditionsAbonnementRoute } from './routes/conditions-abonnement';
import { Route as DailyGridRoute } from './routes/mots-fleches.$date';
import { Route as DailyGridsRoute } from './routes/mots-fleches';
import { Route as AProposRoute } from './routes/a-propos';
import { Route as LobbyRoute } from './routes/lobby.$lobbyId';
import { Route as JoinCodeEntryRoute } from './routes/join';
import { Route as JoinRoute } from './routes/join.$code';
import { Route as DesignSystemRoute } from './routes/design-system';
import { Route as LockupRoute } from './routes/lockup';
import { Route as ContribuerRoute } from './routes/contribuer';
import { Route as ContribuerPairsRoute } from './routes/contribuer.pairs';
import { Route as SignalementsRoute, HistoriqueRoute as SignalementsHistoriqueRoute } from './routes/signalements';
import {
  AccueilRedirectRoute,
  GrilleRedirectRoute,
  MenuRedirectRoute,
  PrivacyRedirectRoute,
} from './routes/redirects';

// Composition root supplies `context`. Keeping `createAppRouter` a
// factory means `ui/` never instantiates `infrastructure/` directly
// (ADR-0002 §7). v2 is the production app at root (ADR-0074); contribuer is registered again as a maintainer-gated surface (ADR-0079).
export interface CreateAppRouterOptions {
  readonly context: AppRouterContext;
}

export function createAppRouter({ context }: CreateAppRouterOptions) {
  // design-system + lockup stay dev-only (ADR-0072).
  const appChildren = [
    IndexRoute,
    PlayRoute,
    FinishRoute,
    GrillesTabsRoute.addChildren([GrillesRoute, GrillesEnCoursRoute, GrillesAFinirRoute, GrillesMultijoueurRoute]),
    APlusieursRoute,
    SurMesureRoute,
    CreerRoute,
    MyGridsRoute,
    MadeGridRoute,
    PourToiRoute,
    PapierRoute,
    PapierGridRoute,
    ReglagesRoute,
    AideRoute,
    CompteRoute,
    AbonnementRoute,
    AbonnementSuccesRoute,
    AbonnementAnnuleRoute,
    ConfidentialiteRoute,
    MentionsLegalesRoute,
    ConditionsAbonnementRoute,
    AProposRoute,
    DailyGridsRoute,
    DailyGridRoute,
    AccueilRedirectRoute,
    GrilleRedirectRoute,
    MenuRedirectRoute,
    PrivacyRedirectRoute,
    LobbyRoute,
    JoinCodeEntryRoute,
    JoinRoute,
    ConnexionRoute,
    ...(import.meta.env.DEV ? [DesignSystemRoute, LockupRoute] : []),
  ];
  // Contribuer parents RootRoute (v1 ContentPage shell owns its own chrome; reparenting would break the lazy-route ids).
  const routeTree = RootRoute.addChildren([
    AppLayoutRoute.addChildren(appChildren),
    ContribuerRoute,
    ContribuerPairsRoute,
    SignalementsRoute,
    SignalementsHistoriqueRoute,
  ]);
  const router = createRouter({ routeTree, context });
  watchPages(router);
  return router;
}
export type AppRouter = ReturnType<typeof createAppRouter>;

declare module '@tanstack/react-router' {
  interface Register {
    router: AppRouter;
  }
}
