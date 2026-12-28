import { css } from 'styled-system/css';

export const focusable = css({ _focusVisible: { outline: '3px solid token(colors.ws.focus)', outlineOffset: '2px' } });

// The far sky follows the page more slowly than the ground; browsers without scroll timelines keep it still.
const behindScroll = { animationTimeline: '--home', animationRange: '0 400px', animationTimingFunction: 'linear', animationFillMode: 'both', _motionReduce: { animationName: 'none' } } as const;
export const homeTimeline = css({ '@supports (animation-timeline: scroll())': { scrollTimelineName: '--home' } });
export const farBody = css({ '@supports (animation-timeline: scroll())': { animationName: 'wsSkyBody', ...behindScroll } });
export const farStars = css({ '@supports (animation-timeline: scroll())': { animationName: 'wsSkyStars', ...behindScroll } });

// Tablets keep the phone layout in one centred column; computers get the wide one.
export const column = css({ width: '100%', marginInline: 'auto', paddingInline: '22px', maxWidth: '604px', lg: { maxWidth: '1088px', paddingInline: '24px' } });

export const pressable = css({ transition: 'transform 120ms', _hover: { transform: 'translateY(-1px)' }, _active: { transform: 'none' }, _motionReduce: { transition: 'none', _hover: { transform: 'none' } } });

// Drawn 4 px past the title above it: its strong colour and rounded corners make it look set back otherwise.
export const skyAction = css({
  display: 'inline-flex', alignItems: 'center', justifyContent: 'center', minHeight: '54px', marginLeft: '-4px', paddingInline: '28px', border: 0, borderRadius: '18px',
  bg: 'ws.skyAction', color: 'ws.onSkyAction', fontFamily: 'wsUi', fontSize: '18px', fontWeight: 'black', textDecoration: 'none', cursor: 'pointer',
  boxShadow: '0 10px 20px -8px color-mix(in srgb, token(colors.ws.action) 60%, transparent)', _soir: { boxShadow: '0 10px 20px -8px rgba(40,25,60,0.55)' }, _dark: { boxShadow: '0 10px 20px -8px rgba(0,0,0,0.55)' },
  _focusVisible: { outline: '3px solid token(colors.ws.focus)', outlineOffset: '2px' },
  _disabled: { opacity: 0.75, cursor: 'default' },
});

export const sectionHead = css({ display: 'flex', alignItems: 'center', justifyContent: 'space-between', minHeight: '44px', marginInline: '3px' });
export const sectionTitle = css({ margin: '0 0 0 -0.02em', fontFamily: 'wsUi', fontSize: '15px', fontWeight: 'black', color: 'ws.text', lg: { fontSize: '17px' } });
export const sectionLink = css({ display: 'inline-flex', alignItems: 'center', gap: '4px', minHeight: '44px', fontFamily: 'wsUi', fontSize: '15px', fontWeight: 'black', color: 'ws.text', textDecoration: 'none', borderRadius: '10px', '& > svg': { marginRight: '-4px' }, _hover: { textDecoration: 'underline' }, _focusVisible: { outline: '3px solid token(colors.ws.focus)', outlineOffset: '2px' } });
