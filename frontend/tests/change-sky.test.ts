import { afterEach, describe, expect, it, vi } from 'vitest';
import { changeSky } from '@/ui/lib/changeSky';

const paint = (ambience: string) => () => { document.documentElement.dataset.ambiance = ambience; };

function browser({ knowsTypes = true, wantsLess = false } = {}) {
  const skipTransition = vi.fn();
  const startViewTransition = vi.fn(({ update }: { update: () => void }) => {
    queueMicrotask(update);
    return { skipTransition, ready: Promise.reject(new Error('skipped')), finished: Promise.resolve() };
  });
  Object.assign(document, { startViewTransition });
  vi.stubGlobal('CSS', { supports: () => knowsTypes });
  vi.stubGlobal('matchMedia', () => ({ matches: wantsLess }));
  return { startViewTransition, skipTransition };
}

describe('changeSky', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    Reflect.deleteProperty(document, 'startViewTransition');
    delete document.documentElement.dataset.ambiance;
  });

  it('changes the ambience under a transition', async () => {
    const { startViewTransition, skipTransition } = browser();
    paint('matin')();
    changeSky(paint('nuit'));
    await vi.waitFor(() => { expect(document.documentElement.dataset.ambiance).toBe('nuit'); });
    expect(startViewTransition).toHaveBeenCalledOnce();
    expect(skipTransition).not.toHaveBeenCalled();
  });

  it('shows nothing when the sky stays the same', async () => {
    const { skipTransition } = browser();
    paint('matin')();
    changeSky(paint('matin'));
    await vi.waitFor(() => { expect(skipTransition).toHaveBeenCalledOnce(); });
  });

  it.each([['wants less motion', { wantsLess: true }], ['has a browser without typed transitions', { knowsTypes: false }]])('changes at once for a player who %s', (_, options) => {
    const { startViewTransition } = browser(options);
    changeSky(paint('soir'));
    expect(document.documentElement.dataset.ambiance).toBe('soir');
    expect(startViewTransition).not.toHaveBeenCalled();
  });

  it('changes at once for a player who chose less motion here', () => {
    const { startViewTransition } = browser();
    document.documentElement.dataset.motion = 'reduced';
    changeSky(paint('soir'));
    delete document.documentElement.dataset.motion;
    expect(document.documentElement.dataset.ambiance).toBe('soir');
    expect(startViewTransition).not.toHaveBeenCalled();
  });

  it('changes at once in a browser without transitions', () => {
    changeSky(paint('soir'));
    expect(document.documentElement.dataset.ambiance).toBe('soir');
  });
});
