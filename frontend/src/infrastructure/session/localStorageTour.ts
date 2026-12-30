// Written by the guided tour of the old site, and still on the devices that saw it.
const TOUR_SEEN_KEY = 'wordsparrow.tour.seen';

export function clearTourSeen(): void {
  try {
    globalThis.localStorage?.removeItem(TOUR_SEEN_KEY);
  } catch {
    // Storage refused: there is nothing to clear.
  }
}
