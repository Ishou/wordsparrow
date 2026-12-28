import { css, cx } from 'styled-system/css';
import { touchRoom } from '@/design-system/touchRoom';

// A veil between the ground of whatever can be pressed and what is drawn on it: nothing moves, so the edge under the pointer never flickers, and nothing drawn turns grey.
export const veil = cx(touchRoom, css({
  WebkitTapHighlightColor: 'transparent',
  _after: { content: '""', position: 'absolute', zIndex: -1, inset: 'var(--veil-inset, 0px)', borderRadius: 'var(--veil-radius, inherit)', bg: 'var(--veil, var(--colors-ws-jade-ink))', opacity: 0, pointerEvents: 'none', transition: 'opacity 140ms ease-out', _motionReduce: { transition: 'none' } },
  // Only a real pointer hovers; after a tap, a phone would keep the veil on.
  '@media (hover: hover) and (pointer: fine)': { '&:hover:not(:disabled)::after': { opacity: 0.08 } },
  '&:active:not(:disabled)::after': { opacity: 0.14 },
}));
/** Words that lead somewhere, underlined on hover: no veil, they have no ground of their own. */
export const focusRing = css({ _focusVisible: { outline: '3px solid token(colors.ws.focus)', outlineOffset: '2px' } });
/** Everything else that can be pressed. */
export const focusable = cx(veil, focusRing);
/** For a line inside a card: the veil goes past the words on both sides. */
export const lineVeil = css({ '--veil-inset': '2px -10px', '--veil-radius': '14px', '--veil': 'token(colors.ws.action)' });
/** For cards, tiles and other shapes with rounded corners under left-aligned words: with the same edge they would look set back. */
export const cardPastWords = css({ marginInline: '-3px' });
/** For a card on the page: its shadow deepens too. */
export const raised = css({ '--veil': 'token(colors.ws.action)', transition: 'box-shadow 160ms ease-out', '@media (hover: hover) and (pointer: fine)': { '&:hover:not(:disabled)': { boxShadow: '0 12px 28px -10px rgba(33, 75, 64, 0.42)' } }, _motionReduce: { transition: 'none' } });

// Three distances: the content scrolls, the sky follows from afar, the sun and stars hardly move. Without scroll timelines both stay still.
const MOVES = '@supports (timeline-scope: --home)';
const fromAfar = { animationTimeline: '--home', animationRange: '0 1200px', animationTimingFunction: 'linear', animationFillMode: 'both', _motionReduce: { animationName: 'none' } } as const;
export const homeTimeline = css({ [MOVES]: { scrollTimelineName: '--home' } });
export const homeTimelineScope = css({ [MOVES]: { timelineScope: '--home' } });
/** From the top of the sky down to the ground, behind the whole page. */
export const backdrop = css({
  position: 'absolute', insetInline: 0, top: 0, height: 'calc(100% + 360px)', pointerEvents: 'none',
  bgImage: 'linear-gradient(token(colors.ws.skyTop), token(colors.ws.skyMid) 230px, token(colors.ws.skyBottom) 440px, token(colors.ws.pageTop) 680px, token(colors.ws.pageBottom))',
  [MOVES]: { animationName: 'wsBackdrop', ...fromAfar },
});
// Standing still, the sun would stay behind the words: it fades out once the page leaves the top.
const away = { transition: 'opacity 400ms', '&[data-scrolled=true]': { opacity: 0 } } as const;
export const farAway = css({ [MOVES]: { animationName: 'wsFarAway', ...fromAfar }, '@supports not (timeline-scope: --home)': away, '@media (prefers-reduced-motion: reduce)': away });

// Tablets keep the phone layout in one centred column; computers get the wide one.
export const column = css({ width: '100%', marginInline: 'auto', paddingInline: '22px', maxWidth: '604px', lg: { maxWidth: '1088px', paddingInline: '24px' } });

// Drawn past the title above it, further under the larger one of a computer: its strong colour and rounded corners make it look set back otherwise.
export const skyAction = cx(veil, css({
  display: 'inline-flex', alignItems: 'center', justifyContent: 'center', minHeight: '54px', marginLeft: { base: '-4px', lg: '-7px' }, paddingInline: '28px', border: 0, borderRadius: '18px',
  bg: 'ws.skyAction', color: 'ws.onSkyAction', fontFamily: 'wsUi', fontSize: '18px', fontWeight: 'black', textDecoration: 'none', cursor: 'pointer',
  boxShadow: '0 10px 20px -8px color-mix(in srgb, token(colors.ws.action) 60%, transparent)', _soir: { '--veil': 'token(colors.ws.onSkyAction)', boxShadow: '0 10px 20px -8px rgba(40,25,60,0.55)' }, _dark: { '--veil': 'token(colors.ws.onSkyAction)', boxShadow: '0 10px 20px -8px rgba(0,0,0,0.55)' },
  _focusVisible: { outline: '3px solid token(colors.ws.focus)', outlineOffset: '2px' },
  _disabled: { opacity: 0.75, cursor: 'default' },
}));

export const sectionHead = css({ display: 'flex', alignItems: 'center', justifyContent: 'space-between', minHeight: '44px', marginInline: '3px' });
export const sectionTitle = css({ margin: '0 0 0 -0.02em', fontFamily: 'wsUi', fontSize: '15px', fontWeight: 'black', color: 'ws.skyText', lg: { fontSize: '17px' } });
export const sectionLink = cx(touchRoom, css({ '--under': '0px', display: 'inline-flex', alignItems: 'center', gap: '4px', minHeight: '44px', fontFamily: 'wsUi', fontSize: '15px', fontWeight: 'black', color: 'ws.skyText', textDecoration: 'none', borderRadius: '10px', '& > svg': { marginRight: '-4px' }, _hover: { textDecoration: 'underline' }, _focusVisible: { outline: '3px solid token(colors.ws.focus)', outlineOffset: '2px' } }));
