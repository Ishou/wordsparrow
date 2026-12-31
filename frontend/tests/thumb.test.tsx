import { render } from '@testing-library/react';
import { expect, it } from 'vitest';
import { Thumb } from '@/ui/resume/Thumb';

const played = (pct: number) => (render(<Thumb pct={pct} />).container.querySelector('[data-played]')!.getAttribute('d')!.match(/M/g) ?? []).length;

it('fills as many of its ten letters as the share played', () => {
  expect([0, 18, 60, 100].map(played)).toEqual([0, 2, 6, 10]);
});
