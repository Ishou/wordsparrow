/** The colour of a seat on the grid (ADR-0129 §7), as the variables the cells read. */
export function seatColorVars(seat: number): Record<string, string> {
  return { '--player-color': `var(--colors-ws-seat${seat % 8})`, '--player-on': 'var(--colors-ws-on-seat)' };
}

// Single-uppercase initial for badges and roster avatars. Strips
// diacritics so "Élodie" → "E" and "Łukasz" → "L". Empty input returns
// "?" so the badge always has something to render.
export function playerInitial(pseudonym: string): string {
  const trimmed = pseudonym.trim();
  if (trimmed.length === 0) return '?';
  const stripped = trimmed.normalize('NFD').replace(/\p{M}/gu, '');
  const [first = '?'] = stripped;
  return first.toUpperCase();
}
