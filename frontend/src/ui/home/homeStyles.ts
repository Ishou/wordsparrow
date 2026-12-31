import { css, cx } from 'styled-system/css';
import { ticket } from '@/design-system/ticket';
import { touchRoom } from '@/design-system/touchRoom';

// One list for every class that needs a transition: two of them on the same element would race.
export const answers = css({ transition: 'scale {durations.geste} {easings.arrive}, box-shadow {durations.geste} {easings.arrive}, background-color {durations.geste} {easings.arrive}' });
// A veil between the ground of whatever can be pressed and what is drawn on it: nothing moves under the pointer, so its edge never flickers, and nothing drawn turns grey.
export const veil = cx(touchRoom, css({
  WebkitTapHighlightColor: 'transparent',
  _after: { content: '""', position: 'absolute', zIndex: -1, inset: 'var(--veil-inset, 0px)', borderRadius: 'var(--veil-radius, inherit)', bg: 'transparent', pointerEvents: 'none', transition: 'background-color {durations.geste} {easings.arrive}' },
  // On the veil, not on the element: some veils go past the words, and the ring would cross them.
  _focusVisible: { outlineStyle: 'none', _after: { outline: '3px solid var(--ring, token(colors.ws.focus))', outlineOffset: '2px' } },
  // Only a real pointer hovers; after a tap, a phone would keep the veil on.
  '@media (hover: hover) and (pointer: fine)': { '&:hover:not(:disabled:not([aria-busy=true]))::after': { bg: 'color-mix(in srgb, var(--veil, var(--colors-ws-jade-ink)) 8%, transparent)' } },
  // At once: a short tap would be over before a veil that fades in.
  '&:active:not(:disabled)::after': { bg: 'color-mix(in srgb, var(--veil, var(--colors-ws-jade-ink)) 20%, transparent)', transitionDuration: '0s' },
}));
/** For what has its own ground: it goes in under the finger. */
export const sinks = cx(answers, css({
  position: 'relative', isolation: 'isolate',
  '&:active:not(:disabled)': { scale: { base: '0.97', _motionReduce: '1' } },
  // Holds a finger that came down on the very edge, which has just moved away from it.
  '&:active:not(:disabled)::before': { content: '""', position: 'absolute', insetInline: 'calc(var(--room-inline, 0px) - 2%)', insetBlock: 'calc(var(--room-block, 0px) - 2%)', zIndex: -2 },
}));
/** Words that lead somewhere, underlined on hover: no veil, they have no ground of their own. */
export const focusRing = css({ _focusVisible: { outline: '3px solid var(--ring, token(colors.ws.focus))', outlineOffset: '2px' } });
/** Everything else that can be pressed. */
export const focusable = veil;
/** For a line inside a card: the veil goes past the words on both sides. */
export const lineVeil = css({ '--veil-inset': '2px -10px', '--veil-radius': 'token(radii.wsRow)', '--veil': 'token(colors.ws.action)' });
/** For cards, tiles and other shapes with rounded corners under left-aligned words: with the same edge they would look set back. */
export const cardPastWords = css({ marginInline: '-3px' });
/** For a card on the page: its shadow deepens too. */
export const raised = cx(sinks, css({ '--veil': 'token(colors.ws.action)', '@media (hover: hover) and (pointer: fine)': { '&:hover:not(:disabled:not([aria-busy=true]))': { boxShadow: 'wsCardHover' } } }));

// Its own layer: where a pixel is a dot, Chrome would paint the page again at each step.
export const scrolls = css({ willChange: { base: 'scroll-position', _motionReduce: 'auto' } });

// Three distances: the content scrolls, the sky follows from afar, the sun and stars hardly move. Without scroll timelines both stay still.
const MOVES = '@supports (timeline-scope: --home)';
const fromAfar = { animationTimeline: '--home', animationRange: '0 1200px', animationTimingFunction: 'linear', animationFillMode: 'both', _motionReduce: { animationName: 'none' } } as const;
// Its own layer: where a pixel is a dot, Chrome paints the words again at each step rather than move them over a sky that moves.
export const homeTimeline = css({ [MOVES]: { scrollTimelineName: '--home', willChange: { base: 'scroll-position', _motionReduce: 'auto' } } });
export const homeTimelineScope = css({ [MOVES]: { timelineScope: '--home' } });
// Without a graphics card the processor draws the whole sky at each step: whole pixels over a plain colour are copied, not blended.
const wholeSky = { bgColor: 'ws.pageBottom', [MOVES]: { animationName: 'wsBackdrop', ...fromAfar, animationTimingFunction: 'steps(360)' } } as const;
export const followsSky = css(wholeSky);
/** For what stands beside the content: nothing passes over it, so it never has to leave. */
export const drifts = css({ [MOVES]: { animationName: 'wsDrifts', ...fromAfar } });
/** Cuts the sky at the edge of the page: as overflow of the page itself, focus could scroll it and take the way back out of sight. */
export const skyFrame = css({ position: 'absolute', inset: 0, overflow: 'hidden', pointerEvents: 'none' });
/** From the top of the sky down to the ground, behind the whole page. */
export const backdrop = css({
  position: 'absolute', insetInline: 0, top: 0, height: 'calc(100% + 360px)', pointerEvents: 'none',
  bgImage: 'linear-gradient(token(colors.ws.skyTop), token(colors.ws.skyMid) 230px, token(colors.ws.skyBottom) 440px, token(colors.ws.pageTop) 680px, token(colors.ws.pageBottom))',
  ...wholeSky,
});
// Standing still, the sun would stay behind the words: it fades out once the page leaves the top.
const away = { transition: 'opacity 400ms', '&[data-scrolled=true]': { opacity: 0 } } as const;
export const farAway = css({ [MOVES]: { animationName: 'wsFarAway', ...fromAfar }, '@supports not (timeline-scope: --home)': away, _motionReduce: away });

/** On the dark sheets under the garden: words, links and focus rings take the light of the page's ground. */
export const onGround = css({ '--colors-ws-sky-text': 'token(colors.ws.groundText)', '--ring': 'token(colors.ws.groundFocus)' });
/** Back to dark on light, on a card that only a computer has. */
export const cardOnComputer = css({ lg: { '--colors-ws-sky-text': 'token(colors.ws.text)', '--ring': 'token(colors.ws.focus)' } });

/** On a computer every row of the home shares these four columns; a row that is not full stays on the left. */
export const fourColumns = css({ lg: { display: 'grid', gridTemplateColumns: 'repeat(4, minmax(0, 1fr))', columnGap: '16px' } });

// Tablets keep the phone layout in one centred column; computers get the wide one.
export const column = css({ width: '100%', marginInline: 'auto', paddingInline: '22px', maxWidth: '604px', lg: { maxWidth: '1088px', paddingInline: '24px' } });

// Drawn past the title above it, further under the larger one of a computer: its strong colour and rounded corners make it look set back otherwise.
export const skyAction = cx(veil, sinks, css({
  '--veil': 'token(colors.ws.onTicket)', display: 'inline-flex', alignItems: 'center', justifyContent: 'center', minHeight: '54px', marginLeft: { base: '-4px', lg: '-7px' }, paddingInline: '30px', border: 0,
  fontFamily: 'wsUi', fontSize: '18px', fontWeight: 'black', textDecoration: 'none', cursor: 'pointer',
}), ticket);

export const sectionHead = css({ display: 'flex', alignItems: 'center', justifyContent: 'space-between', minHeight: '44px', marginInline: '3px' });
export const sectionTitle = css({ margin: '0 0 0 -0.02em', fontFamily: 'wsUi', fontSize: '15px', fontWeight: 'black', color: 'ws.skyText', lg: { fontSize: '17px' } });
/** Without its ring, for a link whose veil already has one. */
export const sectionWords = cx(touchRoom, css({ '--under': '0px', display: 'inline-flex', alignItems: 'center', gap: '4px', minHeight: '44px', fontFamily: 'wsUi', fontSize: '15px', fontWeight: 'black', color: 'ws.skyText', textDecoration: 'none', borderRadius: '10px', '& > svg': { marginRight: '-4px' }, _hover: { textDecoration: 'underline' } }));
export const sectionLink = cx(sectionWords, focusRing);
