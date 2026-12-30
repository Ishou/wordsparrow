export interface Place {
  /** From the left and the top of the square, as shares of its side. */
  readonly x: number;
  readonly y: number;
}

/** A game holds eight players at most (ADR-0018). */
export const SEATS = 8;

// The faces of each row, and the side of a face, for one player to eight; two stand on a diagonal instead.
const ROWS: ReadonlyArray<readonly [number, ReadonlyArray<number>]> = [
  [0.8, [1]], [0.56, [1, 1]], [0.5, [1, 2]], [0.47, [2, 2]], [0.36, [2, 1, 2]], [0.36, [2, 2, 2]], [0.34, [2, 3, 2]], [0.34, [3, 2, 3]],
];

/** Where the faces of `count` players stand in a square, and how large they are. */
export function crowdPlaces(count: number): { readonly side: number; readonly places: ReadonlyArray<Place> } {
  const [side, rows] = ROWS[Math.min(Math.max(count, 1), SEATS) - 1];
  const room = 1 - side;
  if (count === 2) return { side, places: [{ x: 0, y: 0 }, { x: room, y: room }] };
  const step = rows.length === 3 ? room / 2 : room;
  return {
    side,
    places: rows.flatMap((width, row) => {
      const y = rows.length === 1 ? room / 2 : (row * room) / (rows.length - 1);
      const x = (room - (width - 1) * step) / 2;
      return Array.from({ length: width }, (_, i) => ({ x: x + i * step, y }));
    }),
  };
}
