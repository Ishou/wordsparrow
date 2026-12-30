/** Fetches the clue fonts along with a grid, so that its clues are drawn at once and no other page pays for them. */
export function loadClueFont(): void {
  if (typeof document === 'undefined') return;
  void document.fonts?.load('500 13px "WordSparrow Clue"').catch(() => {});
  void document.fonts?.load('600 18px "WordSparrow Clue A"', 'a').catch(() => {});
}
