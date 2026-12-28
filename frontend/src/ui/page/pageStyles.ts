import { css, cx } from 'styled-system/css';
import { veil } from '@/ui/home/homeStyles';

export const roundButton = cx(veil, css({
  '--veil': 'token(colors.ws.action)',
  display: 'flex', alignItems: 'center', justifyContent: 'center', width: '44px', height: '44px', flex: 'none', padding: 0, border: 0, borderRadius: '50%', cursor: 'pointer',
  bg: 'color-mix(in srgb, token(colors.ws.surface) 72%, transparent)', color: 'ws.text', _dark: { bg: 'color-mix(in srgb, token(colors.ws.text) 18%, transparent)' },
  _disabled: { bg: 'transparent', opacity: 0.55, cursor: 'default' },
}));

export const button = cx(veil, css({
  display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '10px', width: '100%', minHeight: '54px', padding: '8px 16px', border: 0, borderRadius: '18px', fontFamily: 'wsUi', fontSize: '17px', fontWeight: 'black', textAlign: 'center', textDecoration: 'none', cursor: 'pointer',
  _focusVisible: { outline: '3px solid token(colors.ws.focus)', outlineOffset: '2px' }, _disabled: { opacity: 0.55, cursor: 'not-allowed' },
}));
export const primary = css({ bg: 'ws.action', color: 'ws.onAction' });
export const quiet = css({ '--veil': 'token(colors.ws.action)', bg: 'ws.surfaceSoft', color: 'ws.text' });
export const danger = css({ '--veil': 'token(colors.ws.action)', bg: 'ws.dangerSoft', color: 'ws.danger' });

export const fieldLabel = css({ display: 'block', marginBottom: '6px', fontFamily: 'wsUi', fontSize: '15px', fontWeight: 'black', color: 'ws.text' });
export const field = css({
  display: 'block', width: '100%', height: '54px', paddingInline: '16px', border: '2px solid token(colors.ws.textMuted)', borderRadius: '18px', bg: 'ws.surfaceSoft', color: 'ws.text', fontFamily: 'wsUi', fontSize: '17px', fontWeight: 'bold', outline: 'none',
  _focusVisible: { borderColor: 'ws.action', boxShadow: '0 0 0 2px token(colors.ws.action)' }, _invalid: { borderColor: 'ws.danger' },
});
export const errorText = css({ margin: '8px 0 0', fontFamily: 'wsUi', fontSize: '15px', fontWeight: 'bold', lineHeight: '20px', color: 'ws.danger' });
export const textButton = cx(veil, css({
  '--veil': 'token(colors.ws.action)', alignSelf: 'center', minHeight: '44px', padding: '0 10px', border: 0, borderRadius: '12px', bg: 'transparent', color: 'ws.text', fontFamily: 'wsUi', fontSize: '16px', fontWeight: 'black', textDecoration: 'underline', textUnderlineOffset: '4px', cursor: 'pointer',
  _focusVisible: { outline: '3px solid token(colors.ws.focus)', outlineOffset: '2px' }, _disabled: { opacity: 0.55, cursor: 'not-allowed' },
}));
export const deep = css({ '--veil': 'token(colors.ws.onJadeInk)', _dark: { '--veil': 'token(colors.ws.action)' }, bg: 'ws.jadeInk', color: 'ws.onJadeInk' });
// A second action straight on the page, outside any card.
export const onSky = css({ '--veil': 'token(colors.ws.action)', bg: 'color-mix(in srgb, token(colors.ws.surface) 72%, transparent)', color: 'ws.text' });
