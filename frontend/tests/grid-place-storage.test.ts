import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { GridPlace } from '@/application/session/GridPlaceStore';
import { GRID_PLACE_KEY, sessionStorageGridPlace as places } from '@/infrastructure/session/sessionStorageGridPlace';

const view = { scale: 0.4333333333333333, x: -12.5, y: 40, whole: true, single: false, chosen: true, width: 390, height: 498.5, cell: 56, stride: 58, dpr: 2.625, pageTop: 0, pageHeight: 0 };
const place: GridPlace = { position: { row: 3, col: 4 }, direction: 'down', view };

beforeEach(() => sessionStorage.clear());

describe('the place kept for the tab', () => {
  it('comes back as it was, for its own grid only, and one at most', () => {
    places.keep('a', place);
    expect(places.read('a')).toEqual(place);
    places.keep('b', { ...place, direction: 'across' });
    expect([places.read('a'), places.read('b')?.direction]).toEqual([null, 'across']);
    expect(sessionStorage).toHaveLength(1);
    places.forget();
    expect(places.read('b')).toBeNull();
  });

  it.each([
    '', 'null', '1', '[]', '{"grid":"a"', '{"grid":"a"}', '{"grid":"a","place":null}', '{"grid":"a","place":7}',
    ...[{ position: null }, { position: { row: 1.5, col: 0 } }, { direction: 'up' }, { view: null }, ...Object.keys(view).map((name) => ({ view: { ...view, [name]: 'x' } })), { view: { ...view, stride: 0 } }, { view: { ...view, scale: -1 } }]
      .map((wrong) => JSON.stringify({ grid: 'a', place: { ...place, ...wrong } })),
  ])('is nothing when what is stored is not a place: %s', (stored) => {
    sessionStorage.setItem(GRID_PLACE_KEY, stored);
    expect(places.read('a')).toBeNull();
  });

  it('does without a storage', () => {
    const refused = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => { throw new Error('denied'); });
    expect(() => places.keep('a', place)).not.toThrow();
    refused.mockRestore();
    expect(places.read('a')).toBeNull();
  });
});
