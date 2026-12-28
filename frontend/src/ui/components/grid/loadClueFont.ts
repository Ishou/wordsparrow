/** Fetches the clue font along with a grid, so that its clues are drawn at once and no other page pays for it. */
export function loadClueFont(): void {
  if (typeof document !== 'undefined') void document.fonts?.load('500 13px "Fredoka Clue"').catch(() => {});
}
