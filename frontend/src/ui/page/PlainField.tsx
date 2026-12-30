import type { ComponentProps, KeyboardEvent } from 'react';
import { PLAIN_FIELD } from '@/ui/lib/plainField';

/** One line of the player's own words, without the passwords, cards and addresses of Android above the keyboard. */
export function PlainField({ onKeyDown, ...props }: Omit<ComponentProps<'input'>, 'type'>) {
  const keepWords = (event: KeyboardEvent<HTMLInputElement>) => {
    // Escape empties a search field in Chrome and Safari.
    if (event.key === 'Escape') event.preventDefault();
    onKeyDown?.(event);
  };
  return <input {...PLAIN_FIELD} {...props} onKeyDown={keepWords} />;
}
