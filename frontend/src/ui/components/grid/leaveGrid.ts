const FOCUSABLE = 'a[href], button:not(:disabled), input:not(:disabled), select:not(:disabled), textarea:not(:disabled), [tabindex]';
const CELL = '[data-cell-kind="letter"]';

/** Hands the focus to the first control after the grid, or to the last one before it when nothing follows. */
export function leaveGrid(): void {
  const all = [...document.querySelectorAll<HTMLElement>(FOCUSABLE)].filter((el) => el.matches(CELL) || el.tabIndex >= 0);
  const cells = all.map((el) => el.matches(CELL));
  const first = cells.indexOf(true);
  const last = cells.lastIndexOf(true);
  if (first < 0) return;
  // A hidden control ignores focus(), so each is tried until one takes it.
  for (const el of [...all.slice(last + 1), ...all.slice(0, first).reverse()]) {
    el.focus();
    if (document.activeElement === el) return;
  }
}
