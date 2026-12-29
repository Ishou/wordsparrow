const ambience = () => document.documentElement.dataset.ambiance;

/** Runs a change of ambience under a transition; a browser without one, or a player who wants none, sees the change at once. */
export function changeSky(change: () => void): void {
  const still = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
  if (still || !document.startViewTransition || !window.CSS?.supports('selector(:active-view-transition-type(sky))')) return change();
  const before = ambience();
  const transition = document.startViewTransition({
    types: ['sky'],
    update: () => {
      change();
      if (ambience() === before) transition.skipTransition();
    },
  });
  // A second change cuts the first one short; both are applied.
  transition.ready.catch(() => {});

  // Meanwhile the browser gives every press to the root: it is handed to what the player sees there.
  const handOver = ({ target, clientX, clientY }: MouseEvent) => {
    if (target !== document.documentElement) return;
    transition.skipTransition();
    void transition.finished.then(() => requestAnimationFrame(() => {
      document.elementFromPoint(clientX, clientY)?.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, view: window, clientX, clientY }));
    }));
  };
  addEventListener('click', handOver);
  void transition.finished.finally(() => removeEventListener('click', handOver));
}
