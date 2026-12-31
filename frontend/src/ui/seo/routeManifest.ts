// Single source of truth for SEO-relevant routes. Imported by:
//   - each indexable route file (for its head() data)
//   - frontend/scripts/generate-sitemap.ts (for sitemap.xml)
//   - frontend/scripts/prerender.ts (for the prerender pass)
//   - frontend/tests/seo-*.test.ts (for assertions)
//
// Adding an indexable route is a one-touch change here.

// Read `fr` directly, not `t()`: the Node build scripts import this module without `import.meta.env` (t()'s dev guard) or the `@/` alias.
import { fr } from '../i18n/messages.fr.ts';
import { OG_IMAGES, type OgImage } from './ogImages.ts';

export const SITE_BASE_URL = 'https://wordsparrow.io';

export interface IndexableRoute {
  readonly path: string;
  readonly title: string;
  /** What a breadcrumb calls it. */
  readonly name: string;
  readonly description: string;
  readonly ogImage: OgImage;
}

export const INDEXABLE_ROUTES: ReadonlyArray<IndexableRoute> = [
  {
    path: '/',
    title: fr['seo.route.home.title'],
    name: fr['seo.breadcrumb.accueil'],
    description: fr['seo.route.home.description'],
    ogImage: OG_IMAGES.home,
  },
  {
    path: '/play',
    title: fr['seo.route.play.title'],
    name: fr['seo.breadcrumb.play'],
    description: fr['seo.route.play.description'],
    ogImage: OG_IMAGES.grille,
  },
  {
    path: '/grilles',
    title: fr['seo.route.grilles.title'],
    name: fr['seo.breadcrumb.grilles'],
    description: fr['seo.route.grilles.description'],
    ogImage: OG_IMAGES.home,
  },
  {
    path: '/aide',
    title: fr['seo.route.aide.title'],
    name: fr['v2.aide.title'],
    description: fr['seo.route.aide.description'],
    ogImage: OG_IMAGES.aide,
  },
  {
    path: '/mentions-legales',
    title: fr['seo.route.mentionsLegales.title'],
    name: fr['v2.mentions.title'],
    description: fr['seo.route.mentionsLegales.description'],
    ogImage: OG_IMAGES.mentionsLegales,
  },
  {
    path: '/confidentialite',
    title: fr['seo.route.confidentialite.title'],
    name: fr['v2.confidentialite.title'],
    description: fr['seo.route.confidentialite.description'],
    ogImage: OG_IMAGES.confidentialite,
  },
  {
    path: '/conditions-abonnement',
    title: fr['seo.route.conditionsAbonnement.title'],
    name: fr['seo.breadcrumb.conditionsAbonnement'],
    description: fr['seo.route.conditionsAbonnement.description'],
    ogImage: OG_IMAGES.conditionsAbonnement,
  },
  {
    path: '/a-propos',
    title: fr['seo.route.aPropos.title'],
    name: fr['v2.apropos.title'],
    description: fr['seo.route.aPropos.description'],
    ogImage: OG_IMAGES.aPropos,
  },
];

export interface PrerenderRoute {
  readonly path: string;
  readonly title: string;
}

// Noindex routes still prerendered so Cloudflare Pages serves the route's own shell, not the home shell.
export const NOINDEX_PRERENDER_ROUTES: ReadonlyArray<PrerenderRoute> = [
  { path: '/compte', title: fr['seo.noindex.compte.title'] },
  { path: '/connexion', title: fr['seo.noindex.connexion.title'] },
  { path: '/contribuer', title: fr['seo.noindex.contribuer.title'] },
  { path: '/contribuer/pairs', title: fr['seo.noindex.contribuerPairs.title'] },
  { path: '/signalements', title: fr['seo.noindex.signalements.title'] },
  { path: '/signalements/historique', title: fr['seo.noindex.signalements.title'] },
  { path: '/reglages', title: fr['seo.noindex.reglages.title'] },
  { path: '/a-plusieurs', title: fr['seo.noindex.together.title'] },
  { path: '/sur-mesure', title: fr['seo.noindex.surMesure.title'] },
  { path: '/creer', title: fr['seo.noindex.authored.title'] },
  { path: '/mes-grilles', title: fr['seo.noindex.mine.title'] },
  { path: '/papier', title: fr['seo.shell.paper.title'] },
  { path: '/join', title: fr['seo.shell.join.title'] },
  { path: '/grilles/en-cours', title: fr['seo.noindex.enCours.title'] },
  { path: '/finish', title: fr['seo.noindex.finish.title'] },
  { path: '/abonnement', title: fr['seo.noindex.abonnement.title'] },
  { path: '/abonnement/succes', title: fr['seo.noindex.abonnementSucces.title'] },
  { path: '/abonnement/annule', title: fr['seo.noindex.abonnementAnnule.title'] },
];

export interface ParamShellRoute {
  // TanStack route pattern this shell stands in for (e.g. '/lobby/$lobbyId').
  readonly routePath: string;
  // Concrete URL the prerenderer loads: syntactically valid param, lobby API hung → pendingComponent.
  readonly prerenderPath: string;
  // dist/<outSlug>.html — the target of the route's `_redirects` 200-rewrite.
  readonly outSlug: string;
  // head() never fires on a hung loader, so the prerenderer injects these; keep in sync with the route's noindexHead.
  readonly title: string;
  readonly description: string;
}

// Param routes can't prerender one file per URL; each gets a single loading shell that public/_redirects serves for every concrete path.
export const PARAM_SHELL_ROUTES: ReadonlyArray<ParamShellRoute> = [
  {
    routePath: '/lobby/$lobbyId',
    prerenderPath: '/lobby/7Hk2pQrS',
    outSlug: 'lobby-shell',
    title: fr['seo.shell.lobby.title'],
    description: fr['seo.shell.lobby.description'],
  },
  {
    routePath: '/join/$code',
    prerenderPath: '/join/A2B3C4',
    outSlug: 'join-shell',
    title: fr['seo.shell.join.title'],
    description: fr['seo.shell.join.description'],
  },
  {
    routePath: '/mes-grilles/$puzzleId',
    prerenderPath: '/mes-grilles/0190e3a4-7a2c-7c9e-8f13-000000000001',
    outSlug: 'mes-grilles-shell',
    title: fr['seo.noindex.made.title'],
    description: fr['seo.noindex.authored.description'],
  },
  {
    routePath: '/papier/$number',
    prerenderPath: '/papier/12',
    outSlug: 'papier-shell',
    title: fr['seo.shell.paper.title'],
    description: fr['seo.shell.paper.description'],
  },
  {
    routePath: '/pour-toi/$puzzleId',
    prerenderPath: '/pour-toi/0190e3a4-7a2c-7c9e-8f13-000000000001',
    outSlug: 'pour-toi-shell',
    title: fr['seo.noindex.received.title'],
    description: fr['seo.noindex.received.description'],
  },
];

// Derived from the sources below so this list can't drift from what actually emits noindex.
export const EXCLUDED_ROUTES: ReadonlyArray<string> = [
  ...NOINDEX_PRERENDER_ROUTES.map((r) => r.path),
  ...PARAM_SHELL_ROUTES.map((r) => r.routePath),
];
