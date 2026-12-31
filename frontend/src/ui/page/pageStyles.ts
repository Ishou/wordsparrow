import { css, cx } from 'styled-system/css';
import { notReady, quietNotReady, wordsNotReady } from '@/design-system/notReady';
import { ticket } from '@/design-system/ticket';
import { sinks, veil } from '@/ui/home/homeStyles';

export const roundButton = cx(veil, sinks, css({
  '--veil': 'token(colors.ws.action)',
  display: 'flex', alignItems: 'center', justifyContent: 'center', width: '44px', height: '44px', flex: 'none', padding: 0, border: 0, borderRadius: 'wsControl', cursor: 'pointer',
  bg: 'ws.surface', color: 'ws.text', boxShadow: 'wsCard',
  _disabled: { bg: 'transparent', color: 'inherit', boxShadow: 'inset 0 0 0 2px currentColor', opacity: 0.55, cursor: 'default' },
}));

/** Around left-aligned words: the buttons and fields below them go 4 px past the words on both sides. */
export const pastWords = css({ '--past': '4px' });
/** The same for a row of buttons, which then share its width as they are. */
export const rowPastWords = css({ '--past': '0px', marginInline: '-4px' });

export const button = cx(veil, sinks, css({
  display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '10px', width: 'calc(100% + 2 * var(--past, 0px))', marginInline: 'calc(-1 * var(--past, 0px))', minHeight: '54px', padding: '8px 20px', border: 0, borderRadius: 'wsControl', fontFamily: 'wsUi', fontSize: '17px', fontWeight: 'black', textAlign: 'center', textDecoration: 'none', cursor: 'pointer',
}));
export const primary = ticket;
export const quiet = cx(css({ '--veil': 'token(colors.ws.action)', bg: 'ws.button', color: 'ws.text', boxShadow: 'wsOnCard' }), quietNotReady);
export const danger = cx(css({ '--veil': 'token(colors.ws.action)', bg: 'ws.dangerSoft', color: 'ws.danger', boxShadow: 'wsOnCard' }), quietNotReady);

export const fieldLabel = css({ display: 'block', marginBottom: '6px', fontFamily: 'wsUi', fontSize: '15px', fontWeight: 'black', color: 'ws.text' });
export const field = css({
  display: 'block', width: 'calc(100% + 2 * var(--past, 0px))', marginInline: 'calc(-1 * var(--past, 0px))', height: '54px', paddingInline: '16px', border: '2px solid token(colors.ws.controlLine)', borderRadius: 'wsControl', bg: 'ws.surfaceSoft', color: 'ws.text', fontFamily: 'wsUi', fontSize: '17px', fontWeight: 'bold', outline: 'none',
  _focusVisible: { borderColor: 'ws.action', boxShadow: '0 0 0 2px token(colors.ws.action)' }, _invalid: { borderColor: 'ws.danger' },
});
export const errorText = css({ margin: '8px 0 0', fontFamily: 'wsUi', fontSize: '15px', fontWeight: 'bold', lineHeight: '20px', color: 'ws.danger' });
/** An error outside any card: red does not read on every part of the sky, so it brings its own ground. */
export const errorOnSky = css({ margin: 0, padding: '10px 16px', borderRadius: 'wsCard', bg: 'ws.dangerSoft', color: 'ws.danger', fontFamily: 'wsUi', fontSize: '15px', fontWeight: 'bold', lineHeight: '20px', textAlign: 'center' });
export const textButton = cx(veil, css({
  '--veil': 'token(colors.ws.action)', alignSelf: 'center', minHeight: '44px', padding: '0 10px', border: 0, borderRadius: 'wsControlSmall', bg: 'transparent', color: 'inherit', fontFamily: 'wsUi', fontSize: '16px', fontWeight: 'black', textDecoration: 'underline', textUnderlineOffset: '4px', cursor: 'pointer',
}), wordsNotReady);
export const deep = cx(css({ '--veil': 'token(colors.ws.onJadeInk)', _dark: { '--veil': 'token(colors.ws.action)' }, bg: 'ws.jadeInk', color: 'ws.onJadeInk', boxShadow: 'wsOnCard' }), notReady);
// A second action straight on the page, outside any card.
export const onSky = cx(css({ '--veil': 'token(colors.ws.action)', bg: 'ws.surface', color: 'ws.text', boxShadow: 'wsCard' }), quietNotReady);

/** What was waited for comes in where its placeholder stood. Behind `useWaited`, so that what was there at once does not move. */
export const appears = css({ animation: 'wsAppear token(durations.passage) token(easings.arrive)' });
/** The same for each part of a card that is already on screen. */
export const partsAppear = css({ '& > *': { animation: 'wsAppear token(durations.passage) token(easings.arrive)' } });
