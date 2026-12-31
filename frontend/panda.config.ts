import { defineConfig } from '@pandacss/dev';
import { paperColours } from './src/design-system/look/paperRoles.ts';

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
        wsReading: { value: '0 1px 2px rgba(20,64,47,0.05), 0 10px 22px rgba(20,64,47,0.08)' },
        wsPanel: { value: '0 24px 60px rgba(20,64,47,0.18)' },
        wsSidePanel: { value: '0 18px 40px -20px rgba(20,40,50,0.5)' },
        wsClue: { value: '0 10px 26px -14px rgba(20,40,50,0.6)' },
        wsNotice: { value: '0 6px 16px -8px rgba(20,40,50,0.6)' },
        wsMessage: { value: '0 2px 10px rgba(20,64,47,0.22)' },
        wsMenu: { value: '0 12px 32px -8px rgba(20,40,34,0.45)' },
        wsPlayMenu: { value: '0 20px 44px -14px rgba(20,40,50,0.5)' },
        wsAccountMenu: { value: '0 16px 44px rgba(20,40,34,0.22)' },
        wsResultAction: { value: '0 10px 20px -8px rgba(20,64,47,0.45)' },
        // On frosted glass: a pill, then a round button.
        wsGlass: { value: '0 2px 12px rgba(20,64,47,0.14)' },
        wsGlassButton: { value: '0 1px 2px rgba(20,64,47,0.08)' },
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
        wsFloating: { value: { base: '0 6px 18px -6px rgba(20,64,47,0.35), 0 0 0 1px rgba(20,64,47,0.06)', _dark: '0 6px 18px -6px rgba(0,0,0,0.6), 0 0 0 1px rgba(255,255,255,0.10)' } },
      },
      // The names, the values and their contrast: ADR-0138.
      colors: paperColours,
    },
    keyframes: {
      cardRise: {
        from: { opacity: '0', transform: 'translateY(8px)' },
        to: { opacity: '1', transform: 'translateY(0)' },
      },
      // Sakura halo around a freshly-solved word before advancing.
      wsSolveGlow: {
        '0%': { boxShadow: '0 0 0 0 rgba(194,47,93,0)' },
        '35%': { boxShadow: '0 0 0 3px rgba(194,47,93,0.55), 0 0 14px 3px rgba(194,47,93,0.45)' },
        '100%': { boxShadow: '0 0 0 0 rgba(194,47,93,0)' },
      },
      // Jade breathing ring; animates outline so it never clobbers the cell's state ring.
      wsValidating: {
        '0%, 100%': { outlineColor: 'rgba(31,111,82,0.06)' },
        '50%': { outlineColor: 'rgba(31,111,82,0.5)' },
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
      wsInk: { '0%, 99%': { color: 'var(--colors-ws-cell-ink)' } },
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
