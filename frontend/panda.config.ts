import { defineConfig } from '@pandacss/dev';
import { pictureHoursCss } from './src/design-system/look/pictureHours.ts';
import { paperColours } from './src/design-system/look/paperRoles.ts';
import { paperLightCss } from './src/design-system/look/paperLight.ts';

// A sheet of paper lit from one side: a thin edge in the light, a shadow on the other, longer as it lies higher.
const paper = (edge: string, across: number, down: number) => `inset calc(var(--paper-side) * 1px) 1px 0 {colors.ws.${edge}}, calc(var(--paper-side) * ${across}px) ${down}px 0 {colors.ws.shade}`;
const SHEET = paper('sheetEdge', 3, 4);
const HIGH_SHEET = paper('sheetEdge', 4, 6);
const ON_SHEET = paper('buttonEdge', 2, 2.5);

// Panda CSS (ADR-0002 §3): shapes, type and motion here; every colour in `paperRoles.ts` (ADR-0138).
export default defineConfig({
  preflight: true,
  globalCss: {
    ...paperLightCss,
    ...pictureHoursCss,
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
        wsSheet: { value: '18px' }, wsPanel: { value: '14px' }, wsSidePanel: { value: '26px' },
        wsCard: { value: '10px' }, wsCardSmall: { value: '10px' }, wsRow: { value: '8px' },
        wsControl: { value: '11px' }, wsControlSmall: { value: '8px' }, wsTicket: { value: '7px' }, wsButton: { value: '11px' }, wsTouchPill: { value: '11px' }, wsPill: { value: '999px' }, wsTrack: { value: '11px' }, wsCodeBox: { value: '9px' },
        wsMenu: { value: '12px' }, wsMenuItem: { value: '8px' }, wsNotice: { value: '10px' }, wsMessage: { value: '9px' },
        wsCell: { value: '8px' }, wsCellDemo: { value: '9px' }, wsKey: { value: '10px' }, wsLetter: { value: '7px' }, wsLetterSmall: { value: '6px' },
        wsPicture: { value: '8px' }, wsPictureLarge: { value: '12px' }, wsIcon: { value: '11px' }, wsIconSmall: { value: '9px' }, wsIconLarge: { value: '12px' }, wsIconSetting: { value: '10px' },
        wsTag: { value: '7px' }, wsTagLarge: { value: '7px' }, wsTagOnSky: { value: '9px' },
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
        wsCard: { value: SHEET },
        wsCardHover: { value: HIGH_SHEET },
        // A sheet that comes from the bottom of a phone, then a button that lies on a card.
        wsSheet: { value: 'inset 0 1.5px 0 {colors.ws.sheetEdge}, 0 -4px 0 {colors.ws.shade}' },
        wsOnCard: { value: ON_SHEET },
        wsReading: { value: SHEET },
        wsPanel: { value: HIGH_SHEET },
        wsSidePanel: { value: '0 18px 40px -20px rgba(20,40,50,0.5)' },
        wsClue: { value: '0 10px 26px -14px rgba(20,40,50,0.6)' },
        wsNotice: { value: SHEET },
        wsMessage: { value: SHEET },
        wsMenu: { value: HIGH_SHEET },
        wsPlayMenu: { value: '0 20px 44px -14px rgba(20,40,50,0.5)' },
        wsAccountMenu: { value: HIGH_SHEET },
        wsResultAction: { value: SHEET },
        // On frosted glass: a pill, then a round button.
        wsGlass: { value: '0 2px 12px rgba(20,64,47,0.14)' },
        wsGlassButton: { value: ON_SHEET },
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
        wsFloating: { value: SHEET },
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
