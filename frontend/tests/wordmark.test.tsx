import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { Lockup, NAME_LARGE, Wordmark } from '@/design-system';

describe('the name drawn in feathers (ADR-0138 §8)', () => {
  it('is hidden by itself, and said once beside the bird', () => {
    const { container } = render(<><Wordmark /><Lockup /></>);
    for (const svg of container.querySelectorAll('svg')) expect(svg).toHaveAttribute('aria-hidden', 'true');
    expect(screen.getByRole('img', { name: 'WordSparrow' })).toHaveAttribute('lang', 'en');
  });

  it('cuts its feathers in its own letters, even twice on a page', () => {
    const { container } = render(<><Wordmark /><Wordmark /></>);
    const ids = [...container.querySelectorAll('[id]')].map(({ id }) => id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const svg of container.querySelectorAll('svg')) {
      const cut = [...svg.querySelectorAll('[clip-path]')].map((feathers) => feathers.getAttribute('clip-path')!.slice(5, -1));
      expect(cut).toHaveLength(2);
      for (const id of cut) {
        const letters = svg.querySelector(`[id="${id}"] use`)!.getAttribute('href')!.slice(1);
        expect(svg.querySelector(`path[id="${letters}"]`)).not.toBeNull();
      }
    }
  });

  it('takes its place from the height of its capitals, before any style or font', () => {
    const { container } = render(<><Wordmark size={15} /><Wordmark size={30} drawing={NAME_LARGE} /></>);
    expect([...container.querySelectorAll('svg')].map((svg) => [svg.getAttribute('width'), svg.getAttribute('height')])).toEqual([['144.7', '15'], ['286.6', '30']]);
  });
});
