import { forwardRef } from 'react';
import { css, cx } from 'styled-system/css';
import { wordsNotReady } from '../../notReady';
import { ticket } from '../../ticket';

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
  _focusVisible: { outline: '3px solid token(colors.ws.focus)', outlineOffset: '2px' },
});

const byVariant = {
  primary: cx(ticket, css({ border: 'none', _active: { transform: 'translateY(1px)' } })),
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
  return <button ref={ref} type={type} className={cx(base, byVariant[variant], variant === 'secondary' && wordsNotReady, className)} {...rest} />;
});
