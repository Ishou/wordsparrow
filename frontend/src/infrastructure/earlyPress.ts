// The app replaces the prerendered page: what the player pressed there (kept by index.html) has to be carried over.

// Past this, the answer would surprise more than it helps; index.html repeats it.
const MAX_AGE_MS = 10_000;

/** Call right before the first render; the returned function repeats the press, to be called once the real page and the player are known. */
export function takeEarlyPress(root: HTMLElement): () => void {
  window.dispatchEvent(new Event('wordsparrow:start'));
  const { early, pressed } = root.querySelector<HTMLElement>('[data-pressed]')?.dataset ?? {};
  const skippedToContent = document.activeElement?.id === 'main-content';
  const { pathname } = window.location;
  let over = false;
  const drop = () => { over = true; };
  window.addEventListener('click', drop, { capture: true, once: true });

  return () => {
    window.removeEventListener('click', drop, true);
    if (over || window.location.pathname !== pathname) return;
    over = true;
    const pressing = early !== undefined && Date.now() - Number(pressed) < MAX_AGE_MS;
    if (!pressing && !skippedToContent) return;
    const control = root.querySelector<HTMLElement>(pressing ? `[data-early="${early}"]` : '#main-content');
    if (document.activeElement === document.body) control?.focus({ preventScroll: true });
    if (pressing) control?.click();
  };
}
