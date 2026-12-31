import { defineConfig } from '@pandacss/dev';

// Panda CSS — ADR-0002 §3 + ADR-0043 (WordSparrow nature/forest visual
// direction; supersedes ADR-0005 §4 palette).
//
// Three-tier color system:
//
//   1. **Ramps** (`tokens.colors`): four tonal scales (primary / secondary /
//      neutral at 50–900; terra sparse at 100–900 — error has narrower usage
//      than brand ramps).
//      - `primary`   — mousse (moss-green brand + success).
//      - `secondary` — miel (honey amber — cursor, in-progress, focus).
//      - `neutral`   — papier + encre (cream paper bg, forest-deep ink
//                      text, sand bordure mid-tones). Warm, paper-toned.
//      - `terra`     — terracotta (error). Distinct hue from secondary,
//                      so error stops aliasing onto the honey ramp.
//
//   2. **Semantic role tokens** (`semanticTokens.colors`): every UI role
//      maps to a ramp shade here. Components reference these names, not
//      ramp shades directly — that's the whole indirection point.
//      Adding a new role is one line below; palette-swapping is changing
//      this file ONLY.
//
//   3. **Components**: reference role tokens (`bg: 'surface'`, `color:
//      'accent'`) or, when a state derivation needs a specific shade
//      (`_hover: { bg: 'primary.700' }`), the renamed ramp.
//
// Palette-swap workflow (this file is the only edit point for visual
// re-themes):
//   1. Re-tune ramps for the new palette (primary / secondary / neutral
//      / terra). Anchors are the load-bearing stops cited in the ADR;
//      interpolated stops are best-effort perceptual ramps.
//   2. Re-map semantic roles to whichever ramp stop carries the right
//      shade for that role. No component code changes required.
//
// Accessibility: WCAG AA contrast is verified at every brand-color
// usage site via `pnpm a11y` (axe-core through Playwright). ADR-0043's
// verification matrix calls out the borderline pairs; if axe-core
// fails one, tune the affected stop in the interpolated ramp range
// rather than touching anchor hexes. See ADR-0050 for the a11y
// baseline policy.
export default defineConfig({
  preflight: true,
  globalCss: {
    // Only Android has to take these fields for a search (`PLAIN_FIELD`).
    'input[type=search]': { appearance: 'none', '&::-webkit-search-cancel-button, &::-webkit-search-decoration': { display: 'none' } },
  },
  include: ['./src/**/*.{ts,tsx}', './og/*.tsx'],
  exclude: [],
  jsxFramework: 'react',
  outdir: 'styled-system',
  conditions: {
    extend: {
      // ADR-0088: dark theme is class-driven (html[data-theme=dark]), set pre-paint from wordsparrow.theme.
      dark: '[data-theme=dark] &',
      // ADR-0129: an ambience changes the sky, what sits on it, and the page background; night also switches the roles above.
      matin: '[data-ambiance=matin] &',
      soir: '[data-ambiance=soir] &',
      // Cannot be pressed yet, and not only for the time of a request.
      notReady: '&:is(:disabled, [data-disabled], [aria-disabled=true]):not([aria-busy=true])',
      // A phone on its side (ADR-0129 §10). The width leaves out an upright one in a split screen, the height an 8-inch tablet.
      lying: '@media (pointer: coarse) and (orientation: landscape) and (min-width: 560px) and (max-height: 449.98px)',
      // A tablet laid down: room for the keys under the grid and the clue beside it (ADR-0129 §17).
      lyingTablet: '@media (pointer: coarse) and (orientation: landscape) and (min-width: 900px) and (min-height: 450px)',
      // The keys of a tablet under the thumbs (data-keys, set pre-paint from wordsparrow.thumbKeys); written twice to win over `_largeText`, which it completes.
      thumbKeys: { '@media (pointer: coarse) and (min-width: 600px) and (min-height: 600px), (pointer: coarse) and (orientation: landscape) and (min-width: 900px) and (min-height: 450px)': { '[data-keys=thumbs][data-keys] &': '@slot' } },
      // Less motion: what the player chose (data-motion, set pre-paint from wordsparrow.reducedMotion), otherwise what the device asks for.
      motionReduce: { '@media (prefers-reduced-motion: reduce)': { ':root:not([data-motion=full]) &': '@slot' }, '[data-motion=reduced] &': '@slot' },
      // Stronger contrast: what the player chose (data-contrast, set pre-paint from wordsparrow.strongContrast), otherwise what the device asks for.
      strongContrast: { '@media (prefers-contrast: more)': { ':root:not([data-contrast=normal]) &': '@slot' }, '[data-contrast=strong] &': '@slot' },
      // Larger letters on a grid (data-text, set pre-paint from wordsparrow.largeText). A page zoomed in until it is lower than this shows them as large already.
      largeText: { '@media (pointer: coarse), (min-height: 320px)': { '[data-text=large] &': '@slot' } },
    },
  },
  theme: {
    tokens: {
      // Motion (ADR-0129 §5): the way in slows down, the way out speeds up.
      easings: {
        arrive: { value: 'cubic-bezier(0.32,0.72,0,1)' },
        part: { value: 'cubic-bezier(0.3,0.2,0.9,0.7)' },
        rebond: { value: 'cubic-bezier(0.34,1.45,0.64,1)' },
      },
      colors: {
        // WordSparrow v2 (ADR-0072) `ws.*` colors live in semanticTokens (ADR-0088: light/dark pairs).
        // Primary ramp — mousse (moss-green brand + success/validation).
        // ADR-0043 anchors:
        //   .100 = #dfeacb (mousse pâle — accentBg, validated cell bg)
        //   .500 = #3f6431 (mousse main — wordmark, CTA, accent text)
        //                   AA tune: ADR anchor #5a8a4a (~4.5:1 on bg)
        //                   below AA threshold; darkened to ~6.3:1.
        //                   Hue unchanged; luminance shift only.
        //   .700 = #2d4920 (mousse profonde — hover, success text)
        //                   Proportionally darkened to preserve the
        //                   .500 → .700 visual separation.
        primary: {
          50:  { value: '#f0f5e8' },
          100: { value: '#dfeacb' },
          200: { value: '#c5d7a5' },
          300: { value: '#a8c180' },
          400: { value: '#6a9358' },
          500: { value: '#3f6431' },
          600: { value: '#365528' },
          700: { value: '#2d4920' },
          800: { value: '#1f3517' },
          900: { value: '#13230f' },
        },
        // Secondary ramp — miel (honey amber — cursor, in-progress,
        // focus, clue-cell surface). ADR-0043 anchors:
        //   .100 = #fbedd0 (miel pâle)
        //   .500 = #c89456 (miel main — secondaryAccent, focusRing)
        //   .700 = #7a4e1a (miel profond — secondaryText, clue text)
        secondary: {
          50:  { value: '#fef7e6' },
          100: { value: '#fbedd0' },
          200: { value: '#f5dca8' },
          300: { value: '#eac480' },
          400: { value: '#dba968' },
          500: { value: '#c89456' },
          600: { value: '#a87538' },
          700: { value: '#7a4e1a' },
          800: { value: '#5a3a14' },
          900: { value: '#3d270c' },
        },
        // Neutral ramp — papier + encre (warm cream paper through
        // sand bordure to forest-deep ink). The page background is
        // paper, not hue-less; the warm cream is intentional ("le
        // papier" anchors the brand). ADR-0043 anchors:
        //   .50  = #faf6eb (papier crème — bg)
        //   .100 = #f5efe0 (papier chaud — surfaceElevated)
        //   .200 = #e0d8c4 (bordure sable — border)
        //   .300 = #d4ccb8 (trait de grille — gridLine)
        //   .500 = #5a655a (encre sourde — fgMuted)
        //                   AA tune: ADR anchor #6a7565 (~4.6:1) was
        //                   borderline; darkened to ~5.6:1. Hue unchanged.
        //   .900 = #1f2e25 (forêt profonde — fg, primary text)
        neutral: {
          50:  { value: '#faf6eb' },
          100: { value: '#f5efe0' },
          200: { value: '#e0d8c4' },
          300: { value: '#d4ccb8' },
          400: { value: '#a8a89a' },
          500: { value: '#5a655a' },
          600: { value: '#4a5450' },
          700: { value: '#2f3a35' },
          800: { value: '#262e2a' },
          900: { value: '#1f2e25' },
        },
        // Terra ramp — terracotta (error). Kept separate from secondary (honey)
        // — error must not share a hue with cursor/focus signals (ADR-0043).
        // Sparse stops — .200 added for the pale tinted-button hover (BAD verdict).
        // Anchors:
        //   .100 = #f5dccc (terracotta pâle — errorBg)
        //   .500 = #b85540 (terracotta main — error icon, accent)
        //   .700 = #9b3f2a (terracotta foncée — errorText; darkened
        //                   from #b85540 per ADR-0043 Option (a) so
        //                   errorText-on-errorBg clears AA small text)
        terra: {
          100: { value: '#f5dccc' },
          200: { value: '#eec3ad' },
          300: { value: '#e2967c' },
          500: { value: '#b85540' },
          700: { value: '#9b3f2a' },
          900: { value: '#5a2417' },
        },
      },
      spacing: {
        // At the foot and on the right of a letter cell; the board overrides it in whole pixels of the screen.
        cellEdge: { value: '1.5px' },
        xs: { value: '0.25rem' },
        sm: { value: '0.5rem' },
        md: { value: '1rem' },
        lg: { value: '2rem' },
        xl: { value: '4rem' },
      },
      fonts: {
        // ADR-0043 §3 dead v1 stack (Outfit/Fraunces/Lekton); reachable only from unregistered v1 routes (ADR-0074).
        body: { value: '"Outfit Variable", system-ui, -apple-system, "Segoe UI", Roboto, sans-serif' },
        heading: { value: '"Fraunces Variable", Georgia, "Times New Roman", serif' },
        // Lekton's constant advance lets clue_metrics.py use a pure char-count predicate.
        mono: { value: '"Lekton", ui-monospace, "SFMono-Regular", Menlo, "Cascadia Code", monospace' },
        // WordSparrow v2 (ADR-0072): Fredoka display and grid letters, Nunito UI, narrow Fredoka clues, Spline Sans Mono figures.
        wsDisplay: { value: '"Fredoka Variable", "Nunito Variable", system-ui, sans-serif' },
        wsUi: { value: '"Nunito Variable", system-ui, -apple-system, "Segoe UI", Roboto, sans-serif' },
        wsMono: { value: '"Spline Sans Mono", ui-monospace, "SFMono-Regular", Menlo, monospace' },
        wsClue: { value: '"WordSparrow Clue", "Fredoka Variable", "Nunito Variable", system-ui, sans-serif' },
        wsClueAlone: { value: '"WordSparrow Clue A", "Fredoka Variable", "Nunito Variable", system-ui, sans-serif' },
      },
      // Type scale — ADR-0005 §5. Mobile-first sizes; the `md` breakpoint
      // bumps each by 1.125× via the `md` conditional in route styles.
      fontSizes: {
        display: { value: '2.5rem' },
        xl: { value: '1.875rem' },
        lg: { value: '1.5rem' },
        md: { value: '1.125rem' },
        body: { value: '1rem' },
        sm: { value: '0.875rem' },
        xs: { value: '0.75rem' },
        xxs: { value: '0.625rem' },
        cell: { value: '1.5rem' },
      },
      fontWeights: {
        regular: { value: '400' },
        medium: { value: '500' },
        semibold: { value: '600' },
        bold: { value: '700' },
        black: { value: '800' },
      },
      radii: {
        sm: { value: '4px' }, md: { value: '8px' }, lg: { value: '16px' },
        // One name per role (ADR-0129): two roles may share a value today and part in another look.
        wsSheet: { value: '28px' }, wsPanel: { value: '28px' }, wsSidePanel: { value: '26px' },
        wsCard: { value: '22px' }, wsCardSmall: { value: '18px' }, wsRow: { value: '14px' },
        wsControl: { value: '18px' }, wsControlSmall: { value: '12px' }, wsButton: { value: '14px' }, wsTouchPill: { value: '22px' }, wsPill: { value: '999px' }, wsTrack: { value: '16px' }, wsCodeBox: { value: '14px' },
        wsMenu: { value: '18px' }, wsMenuItem: { value: '13px' }, wsNotice: { value: '18px' }, wsMessage: { value: '16px' },
        wsCell: { value: '8px' }, wsCellDemo: { value: '9px' }, wsKey: { value: '10px' }, wsLetter: { value: '7px' }, wsLetterSmall: { value: '6px' },
        wsPicture: { value: '14px' }, wsPictureLarge: { value: '16px' }, wsIcon: { value: '15px' }, wsIconSmall: { value: '13px' }, wsIconLarge: { value: '17px' }, wsIconSetting: { value: '14px' },
        wsTag: { value: '9px' }, wsTagLarge: { value: '10px' }, wsTagOnSky: { value: '12px' },
      },
      // Panda can't resolve cross-file import constants; token required (ADR-0036).
      sizes: {
        pageMaxWidth: { value: '720px' },
      },
      shadows: {
        // Subtle near-black glow under floating surfaces (toggle,
        // dialog, dropdown). The rgba is intentionally not bound to
        // a token — it's a shadow tint, not a palette-swap dimension;
        // a light cream surface still wants a near-black-with-warmth
        // shadow rather than a tinted one.
        floating: { value: '0 2px 4px rgba(10, 10, 12, 0.6)' },
        // Cards of the redesigned screens (ADR-0129).
        wsCard: { value: '0 6px 18px -8px rgba(33, 75, 64, 0.28)' },
        wsCardHover: { value: '0 12px 28px -10px rgba(33, 75, 64, 0.42)' },
        wsReading: { value: '0 1px 2px rgba(33,75,64,0.05), 0 10px 22px rgba(33,75,64,0.08)' },
        wsPanel: { value: '0 24px 60px rgba(33,75,64,0.18)' },
        wsSidePanel: { value: '0 18px 40px -20px rgba(20,40,50,0.5)' },
        wsClue: { value: '0 10px 26px -14px rgba(20,40,50,0.6)' },
        wsNotice: { value: '0 6px 16px -8px rgba(20,40,50,0.6)' },
        wsMessage: { value: '0 2px 10px rgba(33,75,64,0.22)' },
        wsMenu: { value: '0 12px 32px -8px rgba(20,40,34,0.45)' },
        wsPlayMenu: { value: '0 20px 44px -14px rgba(20,40,50,0.5)' },
        wsAccountMenu: { value: '0 16px 44px rgba(20,40,34,0.22)' },
        wsResultAction: { value: '0 10px 20px -8px rgba(33,75,64,0.45)' },
        // On frosted glass: a pill, then a round button.
        wsGlass: { value: '0 2px 12px rgba(33,75,64,0.14)' },
        wsGlassButton: { value: '0 1px 2px rgba(33,75,64,0.08)' },
      },
    },
    semanticTokens: {
      // Reduced motion is set here only; 1 ms and not 0, so that `transitionend` and `animationend` still fire.
      durations: {
        geste: { value: { base: '120ms', _motionReduce: '1ms' } },
        passage: { value: { base: '220ms', _motionReduce: '1ms' } },
        eclosion: { value: { base: '420ms', _motionReduce: '1ms' } },
        fete: { value: { base: '1600ms', _motionReduce: '1ms' } },
      },
      shadows: {
        // The main button on the sky, then what floats over a page that scrolls.
        wsSkyAction: { value: { base: '0 10px 20px -8px color-mix(in srgb, {colors.ws.action} 60%, transparent)', _soir: '0 10px 20px -8px rgba(40,25,60,0.55)', _dark: '0 10px 20px -8px rgba(0,0,0,0.55)' } },
        wsFloating: { value: { base: '0 6px 18px -6px rgba(33,75,64,0.35), 0 0 0 1px rgba(33,75,64,0.06)', _dark: '0 6px 18px -6px rgba(0,0,0,0.6), 0 0 0 1px rgba(255,255,255,0.10)' } },
      },
      colors: {
        // WordSparrow v2 chrome (ADR-0072 hues, ADR-0088 night values). Dark values preserve every
        // documented AA pairing; aesthetic re-balancing happens per-surface in the Wave B QA pass.
        ws: {
          jade: { value: { base: '#C4E5D3', _dark: '#46557E' } },
          jadeInk: { value: { base: '#214B40', _dark: '#FBF6E9' } },
          // Text on jadeInk-filled pills — the fill flips near-white in dark, so its ink flips too.
          onJadeInk: { value: { base: '#FFFFFF', _dark: '#1F3550' } },
          sable: { value: { base: '#E8E2C6', _dark: '#35426A' } },
          khaki: { value: { base: '#4C4824', _dark: '#C9D2E6', _strongContrast: { base: '#214B40', _dark: '#FBF6E9' } } },
          // Solved letter-cell fill — muted success-green, softer than chrome jade so a solved grid stays discreet; AA with ws.khaki both themes.
          cellSolved: { value: { base: '#D9E6CC', _dark: '#33584F' } },
          leaf: { value: { base: '#35705A', _dark: '#A9E0C4', _strongContrast: { base: '#214B40', _dark: '#A9E0C4' } } },
          // Letter tiles of the grid: face, then the thin edge under each kind.
          cell: { value: { base: '#FFFDF8', _dark: '#3E4F7A', _strongContrast: { base: '#FFFDF8', _dark: '#1B2542' } } },
          cellEdge: { value: { base: '#DDD5BF', _dark: '#26345A', _strongContrast: { base: '#214B40', _dark: '#E6EBF7' } } },
          // A letter « Vérifier » found wrong, until it is written again: face, edge, letter and cross.
          cellWrong: { value: { base: '#FBE4DB', _dark: '#5A2B2B' } },
          cellWrongEdge: { value: { base: '#E9BFAF', _dark: '#3F1D1F', _strongContrast: { base: '#8A2A14', _dark: '#FFC9BA' } } },
          cellWrongInk: { value: { base: '#A8391F', _dark: '#FFB09B', _strongContrast: { base: '#8A2A14', _dark: '#FFC9BA' } } },
          cellSolvedEdge: { value: { base: '#BCD0AA', _dark: '#21403A', _strongContrast: { base: '#214B40', _dark: '#E6EBF7' } } },
          // Arrow into the first cell of an answer: over 3:1 on every tile, and on the eight seats.
          arrow: { value: { base: '#7A5400', _dark: '#F2CF6E', _strongContrast: { base: '#5A3C00', _dark: '#F2CF6E' } } },
          arrowOnSeat: { value: '#7A5400' },
          or: { value: { base: '#D8C77A', _dark: '#F2CF6E' } },
          sakura: { value: { base: '#D45D83', _dark: '#EFA3BA' } },
          sakuraDark: { value: { base: '#BE4970', _dark: '#EFA3BA', _strongContrast: { base: '#7A2444', _dark: '#FFD0DE' } } },
          sakuraRose: { value: { base: '#E586A4', _dark: '#EFA3BA' } },
          // Active-nav text — the light pink clears AA on the night bar frost.
          navAccent: { value: { base: '#D45D83', _dark: '#EFA3BA' } },
          sakuraBlush: { value: { base: '#F7DEE7', _dark: '#55395A' } },
          // Deep sage clue-cell surface; cream clueText clears AA in both themes (~5.3:1).
          clueSurface: { value: { base: '#4F6E5C', _dark: '#4F6E5C', _strongContrast: { base: '#24402F', _dark: '#16261E' } } },
          // Solved-clue surface; pairs with jadeInk text — dark deepens so the flipped ink stays AA.
          clueSurfaceDone: { value: { base: '#9FBCA8', _dark: '#3C5A4B', _strongContrast: { base: '#D5E8DB', _dark: '#3C5A4B' } } },
          // The clue of a word its author chose, waiting then found: the same pairs in violet, AA as well.
          authorClue: { value: { base: '#5E4B86', _dark: '#73589F', _strongContrast: { base: '#3A2470', _dark: '#3A2470' } } },
          authorClueDone: { value: { base: '#C9BCE3', _dark: '#453663', _strongContrast: { base: '#DDD3F0', _dark: '#453663' } } },
          authorInk: { value: { base: '#3D2E63', _dark: '#FBF6E9' } },
          clueText: { value: { base: '#FBF6E9', _dark: '#FBF6E9', _strongContrast: { base: '#FFFFFF', _dark: '#FFFFFF' } } },
          // Uppercase group-label (eyebrow) — a text color, so it lightens on dark.
          eyebrow: { value: { base: '#543C00', _dark: '#C9D2E6' } },
          // Body copy on content/legal cards — ~7.4:1 on white (light) / ~8:1 on the night card (dark).
          contentInk: { value: { base: '#42594F', _dark: '#C9D2E6', _strongContrast: { base: '#214B40', _dark: '#FBF6E9' } } },
          // 1px separators on cards.
          hairline: { value: { base: '#EEF3EC', _dark: '#3D4A70', _strongContrast: { base: '#5F8A78', _dark: '#A9B4D0' } } },
          // Hover shade for sable buttons.
          sableHover: { value: { base: '#DED7BC', _dark: '#3F4D78' } },
          // Blush bg for the inline hint-error pill (pairs with sakuraDark/sakuraRose text).
          hintErrorBg: { value: { base: '#FBEEF2', _dark: '#4A2F4F' } },
          // Multiplayer presence dots (legible on both themes).
          statusOnline: { value: { base: '#3F9D6E', _dark: '#7FC2A3' } },
          statusIdle: { value: { base: '#C9A227', _dark: '#F2CF6E' } },
          statusLost: { value: { base: '#9A9A9A', _dark: '#A9B4D0' } },
          // Elevated card surface — was a bg:'white' literal before ADR-0088.
          card: { value: { base: '#FFFFFF', _dark: '#2A3556' } },
          // Veil behind sheets and dialogs.
          scrim: { value: { base: 'rgba(15,33,28,0.45)', _dark: 'rgba(15,13,34,0.6)' } },
          // Frosted-glass surfaces over the hero backdrop (pills, round buttons, nav bars).
          glass: { value: { base: 'rgba(255,255,255,0.62)', _dark: 'rgba(66,82,116,0.72)' } },
          // Softer than glassHover — segmented-control off-state hover, byte-identical to its pre-tokenized light value.
          glassSoft: { value: { base: 'rgba(255,255,255,0.55)', _dark: 'rgba(66,82,116,0.6)' } },
          glassHover: { value: { base: 'rgba(255,255,255,0.82)', _dark: 'rgba(83,99,143,0.85)' } },
          glassBorder: { value: { base: 'rgba(255,255,255,0.7)', _dark: 'rgba(251,246,233,0.14)' } },
          // Page hero gradient stops (consumed as CSS vars by the shells).
          heroTop: { value: '{colors.ws.pageTop}' },
          heroBottom: { value: '{colors.ws.pageBottom}' },
          heroFlat: { value: '{colors.ws.pageBottom}' },
          // Loading-placeholder tints — dark reads a touch lighter than its night backdrop so it stays a subtle raised shape.
          skeletonJade: { value: { base: '#BDD9C8', _dark: '#35426A' } },
          skeletonDeep: { value: { base: '#A9CBB8', _dark: '#3D4A70' } },
          // onCard sits on the elevated night card (ws.card), so its dark tint lifts off that surface.
          skeletonOnCard: { value: { base: '#E4ECE7', _dark: '#3D4A70' } },
          // Roles (ADR-0129): new screens ask for these; the older names above stay while screens still use them.
          surface: { value: { base: '#FFFFFF', _dark: '#2A3556' } },
          surfaceSoft: { value: { base: '#F8F3E6', _dark: '#35426A' } },
          text: { value: { base: '#214B40', _dark: '#FBF6E9' } },
          textMuted: { value: { base: '#4C4824', _dark: '#C9D2E6', _strongContrast: { base: '#214B40', _dark: '#FBF6E9' } } },
          line: { value: { base: '#DDF0E5', _dark: '#3D4A70', _strongContrast: { base: '#5F8A78', _dark: '#A9B4D0' } } },
          action: { value: { base: '#BE4970', _dark: '#EFA3BA', _strongContrast: { base: '#7A2444', _dark: '#FFD0DE' } } },
          onAction: { value: { base: '#FFFFFF', _dark: '#3A1226', _strongContrast: { base: '#FFFFFF', _dark: '#2A0C1B' } } },
          actionSoft: { value: { base: '#F9DCE5', _dark: '#6A4568', _strongContrast: { base: '#F9DCE5', _dark: '#4A2C49' } } },
          // Words on actionSoft that are not ready to be pressed: over 5:1 there, by day and at night.
          onActionSoft: { value: { base: '#8A2D50', _dark: '#F9DCE5', _strongContrast: { base: '#7A2444', _dark: '#FFD0DE' } } },
          check: { value: { base: '#35705A', _dark: '#7FC2A3', _strongContrast: { base: '#214B40', _dark: '#7FC2A3' } } },
          onCheck: { value: { base: '#FFFFFF', _dark: '#10291F' } },
          marker: { value: { base: '#F2CF6E', _dark: '#F2CF6E' } },
          onMarker: { value: { base: '#3A2F08', _dark: '#3A2F08' } },
          markerSoft: { value: { base: '#FAEBBE', _dark: '#FAEBBE' } },
          onMarkerSoft: { value: { base: '#4A3D0C', _dark: '#4A3D0C' } },
          danger: { value: { base: '#A8391F', _dark: '#FFB09B', _strongContrast: { base: '#8A2A14', _dark: '#FFC9BA' } } },
          dangerSoft: { value: { base: '#FBE4DB', _dark: '#5A2B2B' } },
          focus: { value: { base: '#1F3550', _dark: '#F2CF6E' } },
          // One colour per mode, white icon on top, the same day and night.
          modeMulti: { value: { base: '#665688', _dark: '#665688' } },
          modeCustom: { value: { base: '#35705A', _dark: '#35705A' } },
          // One colour per seat of a multiplayer game, the same day and night.
          seat0: { value: '#A5CB7C' },
          seat1: { value: '#FBE27F' },
          seat2: { value: '#8FCBEF' },
          seat3: { value: '#E0B3F2' },
          seat4: { value: '#FBB887' },
          seat5: { value: '#BDF6DC' },
          seat6: { value: '#B0B6C6' },
          seat7: { value: '#CDBB93' },
          onSeat: { value: '#214B40' },
          // Deeper than the action rose, which stays under 3:1 on six of the eight seats.
          seatRing: { value: { base: '#A83A60', _strongContrast: '#7A2444' } },
          // Sky and page background, by ambience; the afternoon is the base.
          skyTop: { value: { base: '#8CC1E8', _matin: '#FBE3C4', _soir: '#E79C6E', _dark: '#1F3550' } },
          skyMid: { value: { base: '#B4D9EF', _matin: '#FCEFD8', _soir: '#D98A8E', _dark: '#252E49' } },
          skyBottom: { value: { base: '#DDEFF2', _matin: '#DCEFE1', _soir: '#C7A9C4', _dark: '#2B2742' } },
          skyText: { value: { base: '#214B40', _soir: '#0F2A22', _dark: '#FBF6E9' } },
          skyAction: { value: { base: '#BE4970', _soir: '#FFFFFF', _dark: '#FFFFFF' } },
          onSkyAction: { value: { base: '#FFFFFF', _soir: '#A83A60', _dark: '#A83A60' } },
          skyAccent: { value: { base: '#A83A60', _soir: '#7A2444', _dark: '#F5A9C1' } },
          avatar: { value: { base: '#F6C9D7', _dark: '#F6C9D7' } },
          onAvatar: { value: { base: '#7A2444', _dark: '#7A2444' } },
          pageTop: { value: { base: '#CDE9DA', _matin: '#F6F0DC', _soir: '#F0E0E0', _dark: '#1F3550' } },
          pageBottom: { value: { base: '#BBE0CD', _matin: '#D3E8D6', _soir: '#DAD2E4', _dark: '#221D3B' } },
          surfaceFloating: { value: { base: '#FFFFFF', _dark: '#3F4C74' } },
          keyEdge: { value: { base: 'rgba(33,75,64,0.24)', _dark: 'rgba(0,0,0,0.35)' } },
          // One pastel per kind of settings row, then the state of a subscription or a receipt: the same day and night.
          tileRose: { value: '#F9DCE5' }, onTileRose: { value: '#7A2444' }, tileSky: { value: '#D9ECF6' }, onTileSky: { value: '#1F3550' },
          tileGreen: { value: '#DDF0E5' }, onTileGreen: { value: '#214B40' }, tileSand: { value: '#F8F3E6' }, onTileSand: { value: '#4C4824' },
          pillGood: { value: '#DDF0E5' }, onPillGood: { value: '#214B40' }, pillMuted: { value: '#F8F3E6' }, onPillMuted: { value: '#4C4824' },
          // Small pictures: a grid on a choice, the letters of an option, a grid in a list.
          drawnClue: { value: { base: '#4F6E5C', _dark: '#5E8FA0' } }, drawnWord: { value: '#F0A3BB' }, drawnEdge: { value: '#7FB59B' },
          sample: { value: '#FFFEFA' }, sampleEdge: { value: '#E2D9C3' }, sampleFound: { value: '#8FCBA6' }, sampleFoundEdge: { value: '#5FA37B' }, onSample: { value: '#214B40' },
          thumbClue: { value: { base: '#4F6E5C', _dark: '#7FA08E' } }, thumbLetter: { value: '#E586A4' }, thumbEmpty: { value: { base: '#F2EDDA', _dark: '#46557E' } }, thumbShared: { value: '#B79CF0' },
          // The sun by its height, the moon and the stars, in the sky and on its pictures.
          sunLow: { value: '#F8CE86' }, sunLowHalo: { value: '#F7C877' }, sunHigh: { value: '#F4B048' }, sunRays: { value: '#F0B65A' }, sunSetting: { value: '#F6C98C' }, moon: { value: '#F2ECD6' }, moonFace: { value: '#3B315A' }, star: { value: '#E9E2BD' },
          // The four skies as pictures: each keeps its hour, whatever the ambience of the page.
          pictureMatin: { top: { value: '#FBE3C4' }, mid: { value: '#FCEFD8' }, bottom: { value: '#DCEFE1' } },
          pictureApresMidi: { top: { value: '#8CC1E8' }, mid: { value: '#B4D9EF' }, bottom: { value: '#DDEFF2' } },
          pictureSoir: { top: { value: '#E79C6E' }, mid: { value: '#D98A8E' }, bottom: { value: '#C7A9C4' } },
          pictureNuit: { top: { value: '#1F3550' }, bottom: { value: '#2B2742' } },
        },
        // ── Surfaces ────────────────────────────────────────────────
        bg:             { value: { base: '{colors.neutral.50}', _dark: '#1B2440' } },     // page background (papier crème)
        surface:        { value: { base: '#ffffff', _dark: '#2A3556' } },                 // letter cell ("cellule") — pure white paper
        surfaceMuted:   { value: { base: '{colors.neutral.200}', _dark: '#222C4C' } },    // block / inert-cell — bordure sable
        // Elevated cream surface (e.g. progress-bar track behind a moss
        // fill). Slightly warmer than the page bg so layered panels read.
        surfaceElevated:{ value: { base: '{colors.neutral.100}', _dark: '#35426A' } },
        // Component-specific token; keeps track tweaks isolated from `border` uses
        progressTrackPending: { value: { base: '{colors.neutral.300}', _dark: '#46557E' } },

        // ── Foreground ──────────────────────────────────────────────
        fg:                 { value: { base: '{colors.neutral.900}', _dark: '#FBF6E9' } },  // primary text — forêt profonde on papier
        fgMuted:            { value: { base: '{colors.neutral.500}', _dark: '#C9D2E6' } },  // encre sourde — ~5.6:1 on bg (light) / ~10:1 (dark); AA-safe for de-emphasized small text

        // ── Lines ───────────────────────────────────────────────────
        border:         { value: { base: '{colors.neutral.200}', _dark: '#3D4A70' } },  // UI borders — bordure sable
        gridLine:       { value: { base: '{colors.neutral.300}', _dark: '#46557E' } },  // grid cell perimeter + stack divider — trait de grille
        muted:          { value: { base: '{colors.neutral.200}', _dark: '#3D4A70' } },  // legacy alias of border (used by some lobby code)

        // ── Brand · primary (mousse — moss-green, also the success colour) ──
        accent:         { value: { base: '{colors.primary.500}', _dark: '#7FC2A3' } },  // mousse — wordmark, current-clue, timer
        accentBg:       { value: { base: '{colors.primary.100}', _dark: '#33584F' } },  // mousse pâle (letter-in-word bg, validated cell bg)

        // ── Brand · secondary (miel — honey amber, cursor + focus) ──
        secondaryAccent:{ value: { base: '{colors.secondary.500}', _dark: '#F2CF6E' } },
        secondaryText:  { value: { base: '{colors.secondary.700}', _dark: '#F2CF6E' } },

        // ── Status ─────────────────────────────────────────────────
        // `success` aliased onto mousse primary (validation cells,
        // progress, timer). `error` uses the dedicated `terra` ramp — kept
        // separate from secondary (honey) so error and focus carry distinct hues.
        success:        { value: { base: '{colors.primary.500}', _dark: '#7FC2A3' } },
        successBg:      { value: { base: '{colors.primary.100}', _dark: '#33584F' } },
        error:          { value: { base: '{colors.terra.500}', _dark: '#FFB09B' } },
        errorBg:        { value: { base: '{colors.terra.100}', _dark: '#5A2B2B' } },
        errorText:      { value: { base: '{colors.terra.700}', _dark: '#FFB09B' } },     // #9b3f2a per ADR-0043 Option (a)

        // ── On-bg foregrounds ───────────────────────────────────────
        // Text colors paired with specific solid backgrounds.
        onAccent:       { value: { base: '#ffffff', _dark: '#10291F' } },                  // text on solid mousse CTA / "Vérifier" button — pure white "sur mousse"

        // ── Focus ───────────────────────────────────────────────────
        focusRing:      { value: { base: '{colors.secondary.500}', _dark: '#F2CF6E' } },

        // Band tri-state tokens: pristine → honey pale; modified → deeper honey; saved → mousse green.
        metaSuggestedBg:   { value: { base: '{colors.secondary.50}', _dark: '#35426A' } },
        metaSuggestedLine: { value: { base: '{colors.secondary.300}', _dark: '#7F7A6E' } },
        metaSuggestedText: { value: { base: '{colors.secondary.700}', _dark: '#FAEBBE' } },
        metaModifiedBg:    { value: { base: '{colors.secondary.100}', _dark: '#46476A' } },
        metaModifiedLine:  { value: { base: '{colors.secondary.500}', _dark: '#F2CF6E' } },
        metaModifiedText:  { value: { base: '{colors.secondary.800}', _dark: '#FAEBBE' } },
        metaSavedBg:       { value: { base: '{colors.primary.100}', _dark: '#33584F' } },
        metaSavedLine:     { value: { base: '{colors.primary.300}', _dark: '#7FC2A3' } },
        metaSavedText:     { value: { base: '{colors.primary.700}', _dark: '#C4E5D3' } },
      },
    },
    keyframes: {
      cardRise: {
        from: { opacity: '0', transform: 'translateY(8px)' },
        to: { opacity: '1', transform: 'translateY(0)' },
      },
      // Sakura halo around a freshly-solved word before advancing.
      wsSolveGlow: {
        '0%': { boxShadow: '0 0 0 0 rgba(212,93,131,0)' },
        '35%': { boxShadow: '0 0 0 3px rgba(212,93,131,0.55), 0 0 14px 3px rgba(212,93,131,0.45)' },
        '100%': { boxShadow: '0 0 0 0 rgba(212,93,131,0)' },
      },
      // Jade breathing ring; animates outline so it never clobbers the cell's state ring.
      wsValidating: {
        '0%, 100%': { outlineColor: 'rgba(79,110,92,0.06)' },
        '50%': { outlineColor: 'rgba(79,110,92,0.5)' },
      },
      // Head-shake on a completed-but-wrong word.
      wsShake: {
        '0%, 100%': { transform: 'rotate(0deg)' },
        '25%': { transform: 'rotate(-3deg)' },
        '50%': { transform: 'rotate(3deg)' },
        '75%': { transform: 'rotate(-2deg)' },
      },
      // A finished grid: the screen fades in and its flowers open once.
      wsFade: { from: { opacity: '0' }, to: { opacity: '1' } },
      wsFadeOut: { from: { opacity: 'var(--lit-from, 1)' }, to: { opacity: '0' } },
      wsPageIn: { from: { transform: 'translateX(28px)', opacity: '0.4' } },
      // The home, once a day: the sun comes up, the flowers open, the bird flies in.
      wsBodyIn: { from: { translate: '0 32px', opacity: '0' } },
      wsFlowerIn: { from: { scale: '0', rotate: '-40deg' } },
      wsBirdIn: { '0%': { translate: '110px -120px', rotate: '-16deg' }, '80%': { translate: '0 0', rotate: '5deg' } },
      // Today's grid finished: the bird leaves its place, 1.45 times larger, to the flower.
      wsBirdMoves: { '0%': { translate: 'var(--from-today) calc(-5px * var(--k))', scale: '1.45' }, '50%': { translate: 'calc(var(--from-today) / 2) -16px', scale: '1.2' } },
      wsBirdHops: { '45%': { translate: '0 -11px', rotate: '-5deg' } },
      wsPetalFalls: { '15%, 75%': { opacity: '1' }, '100%': { translate: '-46px 74px', rotate: '210deg' } },
      wsInk: { '0%, 99%': { color: 'var(--colors-ws-text)' } },
      wsSpin: { from: { transform: 'rotate(0deg)' }, to: { transform: 'rotate(360deg)' } },
      // Settings bottom sheet entrance: rises from the bottom edge.
      wsSheetUp: {
        from: { transform: 'translateY(100%)' },
        to: { transform: 'translateY(0)' },
      },
      wsBackdrop: { to: { transform: 'translateY(-360px)' } },
      wsDrifts: { to: { transform: 'translateY(-90px)' } },
      // The sun is gone before the first words reach it.
      wsFarAway: { '3%': { opacity: '1' }, '14%': { opacity: '0' }, '100%': { opacity: '0', transform: 'translateY(-140px)' } },
      // Bottom sheet exit: slides down from where the finger left it.
      wsSheetDown: {
        from: { transform: 'translateY(var(--pull-from, 0px))', opacity: '1' },
        to: { transform: 'translateY(100%)', opacity: '0' },
      },
      // A shape kept for what is still to come; it goes back to its own opacity at both ends.
      wsBreathe: { '50%': { opacity: 'var(--breath, 0.55)' } },
      wsAppear: { from: { opacity: '0' } },
      wsMessageUp: { from: { transform: 'translateY(16px)', opacity: '0' } },
      wsMessageDown: { to: { transform: 'translateY(16px)', opacity: '0' } },
    },
  },
});
