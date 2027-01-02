import { useEffect } from 'react';

/** The button that led to the next question of a sheet goes away with the focus: the sheet takes it, and its new title is read. */
export function useStepFocus(step: unknown): void {
  useEffect(() => {
    if (document.activeElement === document.body) document.querySelector<HTMLElement>('[role="dialog"][data-state="open"]')?.focus();
  }, [step]);
}
