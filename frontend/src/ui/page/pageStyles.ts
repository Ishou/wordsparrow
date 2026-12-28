import { css } from 'styled-system/css';

export const roundButton = css({
  display: 'flex', alignItems: 'center', justifyContent: 'center', width: '44px', height: '44px', flex: 'none', padding: 0, border: 0, borderRadius: '50%', cursor: 'pointer',
  bg: 'color-mix(in srgb, token(colors.ws.surface) 72%, transparent)', color: 'ws.text', _dark: { bg: 'color-mix(in srgb, token(colors.ws.text) 18%, transparent)' },
  _disabled: { bg: 'transparent', opacity: 0.55, cursor: 'default' },
});
