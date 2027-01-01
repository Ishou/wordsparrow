import { render } from '@testing-library/react';
import { expect, it } from 'vitest';
import { Thumb } from '@/ui/resume/Thumb';
import { filledPlaces } from '@/ui/v2/gridDrawing';

const played = (pct: number) => (render(<Thumb pct={pct} />).container.querySelector('[data-played]')!.getAttribute('d')!.match(/M/g) ?? []).length;

it('fills as many of its ten letters as the share played', () => {
  expect([0, 18, 60, 100].map(played)).toEqual([0, 2, 6, 10]);
});

it('shows a grid just begun as begun, and one almost finished as unfinished', () => {
  expect([1, 4, 95, 99].map(played)).toEqual([1, 1, 9, 9]);
});

it('never fills more than its places, even for more letters than the grid holds', () => {
  expect([filledPlaces(0.999, 28), filledPlaces(1, 28), filledPlaces(1.2, 28)]).toEqual([27, 28, 28]);
});
