/** Hands the focus to the way back of the page: Escape then Enter leaves. */
export function leaveGrid(): void {
  document.querySelector<HTMLElement>('[data-way-back]')?.focus();
}
