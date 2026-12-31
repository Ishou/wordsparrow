import { css, cx } from 'styled-system/css';
import { notReady, quietNotReady, wordsNotReady } from '@/design-system/notReady';
import { sinks, veil } from '@/ui/home/homeStyles';

export const roundButton = cx(veil, sinks, css({
  '--veil': 'token(colors.ws.action)',
  display: 'flex', alignItems: 'center', justifyContent: 'center', width: '44px', height: '44px', flex: 'none', padding: 0, border: 0, borderRadius: '50%', cursor: 'pointer',
  bg: 'color-mix(in srgb, token(colors.ws.surface) 72%, transparent)', color: 'ws.text', _dark: { bg: 'color-mix(in srgb, token(colors.ws.text) 18%, transparent)' },
  _disabled: { bg: 'transparent', opacity: 0.55, cursor: 'default' },
}));

/** Around left-aligned words: the buttons and fields below them go 4 px past the words on both sides. */
export const pastWords = css({ '--past': '4px' });
/** The same for a row of buttons, which then share its width as they are. */
export const rowPastWords = css({ '--past': '0px', marginInline: '-4px' });

export const button = cx(veil, sinks, css({
  display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '10px', width: 'calc(100% + 2 * var(--past, 0px))', marginInline: 'calc(-1 * var(--past, 0px))', minHeight: '54px', padding: '8px 16px', border: 0, borderRadius: 'wsControl', fontFamily: 'wsUi', fontSize: '17px', fontWeight: 'black', textAlign: 'center', textDecoration: 'none', cursor: 'pointer',
}));
export const primary = cx(css({ bg: 'ws.action', color: 'ws.onAction' }), notReady);
export const quiet = cx(css({ '--veil': 'token(colors.ws.action)', bg: 'ws.surfaceSoft', color: 'ws.text' }), quietNotReady);
export const danger = cx(css({ '--veil': 'token(colors.ws.action)', bg: 'ws.dangerSoft', color: 'ws.danger' }), quietNotReady);

export const fieldLabel = css({ display: 'block', marginBottom: '6px', fontFamily: 'wsUi', fontSize: '15px', fontWeight: 'black', color: 'ws.text' });
export const field = css({
  display: 'block', width: 'calc(100% + 2 * var(--past, 0px))', marginInline: 'calc(-1 * var(--past, 0px))', height: '54px', paddingInline: '16px', border: '2px solid token(colors.ws.textMuted)', borderRadius: 'wsControl', bg: 'ws.surfaceSoft', color: 'ws.text', fontFamily: 'wsUi', fontSize: '17px', fontWeight: 'bold', outline: 'none',
  _focusVisible: { borderColor: 'ws.action', boxShadow: '0 0 0 2px token(colors.ws.action)' }, _invalid: { borderColor: 'ws.danger' },
});
export const errorText = css({ margin: '8px 0 0', fontFamily: 'wsUi', fontSize: '15px', fontWeight: 'bold', lineHeight: '20px', color: 'ws.danger' });
/** An error outside any card: red does not read on every part of the sky, so it brings its own ground. */
export const errorOnSky = css({ margin: 0, padding: '10px 16px', borderRadius: '14px', bg: 'ws.dangerSoft', color: 'ws.danger', fontFamily: 'wsUi', fontSize: '15px', fontWeight: 'bold', lineHeight: '20px', textAlign: 'center' });
export const textButton = cx(veil, css({
  '--veil': 'token(colors.ws.action)', alignSelf: 'center', minHeight: '44px', padding: '0 10px', border: 0, borderRadius: 'wsControlSmall', bg: 'transparent', color: 'ws.text', fontFamily: 'wsUi', fontSize: '16px', fontWeight: 'black', textDecoration: 'underline', textUnderlineOffset: '4px', cursor: 'pointer',
}), wordsNotReady);
export const deep = cx(css({ '--veil': 'token(colors.ws.onJadeInk)', _dark: { '--veil': 'token(colors.ws.action)' }, bg: 'ws.jadeInk', color: 'ws.onJadeInk' }), notReady);
// A second action straight on the page, outside any card.
export const onSky = cx(css({ '--veil': 'token(colors.ws.action)', bg: 'color-mix(in srgb, token(colors.ws.surface) 72%, transparent)', color: 'ws.text' }), quietNotReady);

/** What was waited for comes in where its placeholder stood. Behind `useWaited`, so that what was there at once does not move. */
export const appears = css({ animation: 'wsAppear token(durations.passage) token(easings.arrive)' });
/** The same for each part of a card that is already on screen. */
export const partsAppear = css({ '& > *': { animation: 'wsAppear token(durations.passage) token(easings.arrive)' } });
