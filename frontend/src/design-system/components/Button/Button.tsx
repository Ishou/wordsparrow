import { forwardRef } from 'react';
import { css, cx } from 'styled-system/css';
import { notReady, wordsNotReady } from '../../notReady';

const base = css({
  display: 'inline-flex',
  alignItems: 'center',
  justifyContent: 'center',
  fontFamily: 'wsUi',
  fontWeight: 'black',
  fontSize: '17px',
  paddingInline: 'lg',
  paddingBlock: '14px',
  borderRadius: 'wsButton',
  cursor: 'pointer',
  transition: 'box-shadow 120ms ease-out, opacity 120ms ease-out, transform 120ms ease-out',
  _focusVisible: { outline: '3px solid token(colors.ws.sakuraRose)', outlineOffset: '2px' },
});

const byVariant = {
  // sakuraDark (not sakura) so white text clears AA; hover deepens the glow, press dips.
  primary: css({ bg: 'ws.sakuraDark', color: 'ws.onAction', border: 'none', boxShadow: '0 8px 18px rgba(212,93,131,0.32)', '&:hover:not(:disabled)': { boxShadow: '0 10px 24px rgba(212,93,131,0.42)' }, _active: { transform: 'translateY(1px)', boxShadow: '0 4px 12px rgba(212,93,131,0.30)' } }),
  secondary: css({ bg: 'transparent', color: 'ws.jadeInk', border: '1.6px solid token(colors.ws.jadeInk)', fontWeight: 'bold', '&:hover:not(:disabled)': { bg: 'ws.jade' } }),
} as const;

export type ButtonVariant = keyof typeof byVariant;

export interface ButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  readonly variant?: ButtonVariant;
}

export const Button = forwardRef<HTMLButtonElement, ButtonProps>(function Button(
  { variant = 'primary', type = 'button', className, ...rest },
  ref,
) {
  return <button ref={ref} type={type} className={cx(base, byVariant[variant], variant === 'primary' ? notReady : wordsNotReady, className)} {...rest} />;
});
