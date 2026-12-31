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
