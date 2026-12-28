import { PinInput as ArkPinInput } from '@ark-ui/react/pin-input';
import { forwardRef } from 'react';
import { css } from 'styled-system/css';

// Sibling of PinInput (ADR-0091): numeric slots, no Crockford alphabet/paste extraction.

const OTP_CODE_LENGTH = 6;

const rootStyles = css({ width: '100%', maxWidth: '360px', marginInline: 'auto' });

// Visually-hidden label — Ark's Label part still names the group for assistive tech.
const labelStyles = css({
  position: 'absolute',
  width: '1px',
  height: '1px',
  padding: 0,
  margin: '-1px',
  overflow: 'hidden',
  clip: 'rect(0, 0, 0, 0)',
  whiteSpace: 'nowrap',
  border: 0,
});

const controlStyles = css({ display: 'flex', gap: '8px', width: '100%' });

const slotStyles = css({
  flex: 1, minWidth: 0, height: '58px', padding: 0, border: '2px solid token(colors.ws.textMuted)', borderRadius: '14px', bg: 'ws.surfaceSoft', color: 'ws.text', fontFamily: 'wsDisplay', fontSize: '25px', fontWeight: 'semibold', fontVariantNumeric: 'tabular-nums', textAlign: 'center', outline: 'none',
  _focus: { borderColor: 'ws.action', boxShadow: '0 0 0 2px token(colors.ws.action)' },
  _invalid: { borderColor: 'ws.danger' },
  _disabled: { opacity: 0.6, cursor: 'not-allowed' },
});

const errorStyles = css({ margin: '10px 0 0', fontFamily: 'wsUi', fontSize: '15px', fontWeight: 'bold', color: 'ws.danger' });

export interface OtpCodeInputProps {
  readonly label: string;
  readonly value: string;
  readonly onValueChange: (next: string) => void;
  readonly disabled?: boolean;
  readonly invalid?: boolean;
  readonly errorText?: string;
  readonly placeholder?: string;
  readonly readOnly?: boolean;
  readonly autoFocus?: boolean;
}

export const OtpCodeInput = forwardRef<HTMLDivElement, OtpCodeInputProps>(function OtpCodeInput(
  { label, value, onValueChange, disabled, invalid, errorText, placeholder = '', readOnly, autoFocus },
  ref,
) {
  // Ark's `value` is a `string[]`; pad the controlled string to match.
  const slots = Array.from({ length: OTP_CODE_LENGTH }, (_, i) => value[i] ?? '');

  return (
    <ArkPinInput.Root
      ref={ref}
      value={slots}
      type="numeric"
      otp
      disabled={disabled}
      invalid={invalid}
      readOnly={readOnly}
      autoFocus={autoFocus}
      placeholder={placeholder}
      onValueChange={(detail) => onValueChange(detail.valueAsString)}
      className={rootStyles}
    >
      <ArkPinInput.Label className={labelStyles}>{label}</ArkPinInput.Label>
      <ArkPinInput.Control className={controlStyles}>
        {Array.from({ length: OTP_CODE_LENGTH }, (_, index) => (
          <ArkPinInput.Input
            key={index}
            index={index}
            aria-label={label}
            className={slotStyles}
          />
        ))}
      </ArkPinInput.Control>
      {invalid && errorText != null ? (
        <p className={errorStyles} role="alert">{errorText}</p>
      ) : null}
      <ArkPinInput.HiddenInput />
    </ArkPinInput.Root>
  );
});
