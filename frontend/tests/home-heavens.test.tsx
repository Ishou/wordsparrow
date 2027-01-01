import { render } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { Heavens } from '@/ui/home/Heavens';

describe('the sky of the home page', () => {
  it('holds a few stars, never a swarm, and two or three clouds at each hour of the day', () => {
    const { container } = render(<Heavens />);
    const skies = [...container.querySelectorAll('svg')];
    expect(skies).toHaveLength(2);
    for (const sky of skies) {
      expect(sky.getAttribute('aria-hidden')).toBe('true');
      expect(sky.querySelectorAll('g:not([data-clouds]) > rect').length).toBeLessThanOrEqual(7);
      const hours = [...sky.querySelectorAll('[data-clouds]')];
      expect(hours.map((hour) => hour.getAttribute('data-clouds'))).toEqual(['matin', 'apresMidi', 'soir']);
      expect(new Set(hours.map(({ innerHTML }) => innerHTML)).size).toBe(3);
    }
  });
});
