import { renderHook } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { useSoloGridAnalytics } from '@/ui/play/useSoloGridAnalytics';

const grid = { width: 11, height: 9 };

function setup(resumed: boolean, of: object = grid) {
  const trackEvent = vi.fn();
  const analytics = { trackEvent };
  const hook = renderHook(
    (props: { finished: boolean; seconds: number }) => useSoloGridAnalytics({ analytics, grid: { ...grid, ...of }, resumed, finished: props.finished, seconds: () => props.seconds }),
    { initialProps: { finished: false, seconds: 0 } },
  );
  return { trackEvent, ...hook };
}

describe('useSoloGridAnalytics', () => {
  it('reports nothing until the player acts', () => {
    expect(setup(false).trackEvent).not.toHaveBeenCalled();
  });

  it('reports the start once, on the first action', () => {
    const { result, trackEvent } = setup(false);
    result.current();
    result.current();
    expect(trackEvent.mock.calls).toEqual([['frontend', 'grid_started:v1', 'gridSize=11x9;mode=solo', undefined]]);
  });

  it('tells a grid made by a player apart, never whose it is', () => {
    const { result, trackEvent } = setup(false, { authored: { authorName: 'Camille' } });
    result.current();
    expect(trackEvent.mock.calls).toEqual([['frontend', 'grid_started:v1', 'gridSize=11x9;mode=authored', undefined]]);
  });

  it('reports a resume once instead of a new start', () => {
    const { result, trackEvent } = setup(true);
    result.current();
    result.current();
    expect(trackEvent.mock.calls).toEqual([['frontend', 'grid_resumed:v1', 'gridSize=11x9;mode=solo', undefined]]);
  });

  it('reports the finish once, with the time played in seconds', () => {
    const { rerender, trackEvent } = setup(true);
    rerender({ finished: true, seconds: 252 });
    rerender({ finished: true, seconds: 253 });
    expect(trackEvent.mock.calls).toEqual([['frontend', 'grid_finished:v1', 'gridSize=11x9;mode=solo', 252]]);
  });
});
