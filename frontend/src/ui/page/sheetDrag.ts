/** Where the finger was, and when. */
export interface Point {
  readonly y: number;
  readonly at: number;
}

const RECENT_MS = 80;
const FLICK = 0.5;
const TREMBLE = 12;
const ENOUGH = 0.35;
const GIVES_UP = 24;

/** How far the sheet goes for a finger that moved by `dy`. */
export function follow(dy: number): number {
  return dy >= 0 ? dy : Math.max(-GIVES_UP, dy / 6);
}

/** Pixels per millisecond over the last moments, downwards. */
export function speed(points: ReadonlyArray<Point>): number {
  const last = points.at(-1);
  const first = points.find(({ at }) => last !== undefined && last.at - at <= RECENT_MS);
  return !last || !first || last.at === first.at ? 0 : (last.y - first.y) / (last.at - first.at);
}

/** Whether a sheet let go of there closes, or comes back. */
export function letsGo({ pulled, height, speed }: { readonly pulled: number; readonly height: number; readonly speed: number }): boolean {
  if (pulled <= TREMBLE || speed < -FLICK) return false;
  return speed > FLICK || pulled > height * ENOUGH;
}
