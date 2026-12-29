// Read `fr` directly, not `t()`: the Node build scripts import this module (see routeManifest.ts).
import { fr } from '../i18n/messages.fr.ts';

export const OG_SIZE = { width: 1200, height: 630 } as const;

// Social networks keep an image by its address: raise it with every new drawing, then run `pnpm og:images`.
const VERSION = 3;

export interface OgImage {
  /** Root-relative, a file of `public/`. */
  readonly path: string;
  readonly title: string;
  readonly line?: string;
  readonly alt: string;
}

function card(name: string, title: string, line?: string): OgImage {
  return { path: `/og-${name}-v${VERSION}.png`, title, line, alt: ['WordSparrow', title, line].filter(Boolean).join(' — ') };
}

export const OG_IMAGES = {
  home: card('home', fr['seo.og.home.title'], fr['seo.og.home.line']),
  grille: card('grille', fr['seo.og.grille.title'], fr['seo.og.grille.line']),
  aide: card('aide', fr['seo.og.aide.title'], fr['seo.og.aide.line']),
  confidentialite: card('confidentialite', fr['v2.confidentialite.title']),
  mentionsLegales: card('mentions-legales', fr['v2.mentions.title']),
  conditionsAbonnement: card('conditions-abonnement', fr['seo.og.conditionsAbonnement.title']),
  aPropos: card('a-propos', fr['v2.apropos.title']),
} as const satisfies Record<string, OgImage>;

export type OgImageName = keyof typeof OG_IMAGES;
