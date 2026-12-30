import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

// Capture handlers and the constructor options the SUT passes to Workbox.
const controllingHandlers: Array<() => void> = [];
const waitingHandlers: Array<() => void> = [];
const constructorCalls: Array<{ scriptUrl: string; options?: unknown }> = [];
let registerResult: { waiting?: unknown } = {};
const wbRegister = vi.fn(() => Promise.resolve(registerResult));
const wbUpdate = vi.fn(() => Promise.resolve());
const wbMessageSkipWaiting = vi.fn();

// Vitest 4 narrowed `vi.fn().mockImplementation(arrow)` so the resulting
// mock is no longer constructable (`new MockedFn(...)` throws "is not a
// constructor"). Use a regular `function` expression so it carries its
// own `[[Construct]]` slot. Same observable behaviour, different shape.
vi.mock('workbox-window', () => ({
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  Workbox: vi.fn(function (this: any, scriptUrl: string, options?: unknown) {
    constructorCalls.push({ scriptUrl, options });
    this.addEventListener = (type: string, fn: () => void) => {
      if (type === 'controlling') controllingHandlers.push(fn);
      if (type === 'waiting') waitingHandlers.push(fn);
    };
    this.register = wbRegister;
    this.update = wbUpdate;
    this.messageSkipWaiting = wbMessageSkipWaiting;
  }),
}));

import { registerServiceWorker } from '@/infrastructure/pwa';

const fireControlling = () => {
  for (const fn of controllingHandlers) fn();
};
const fireWaiting = () => {
  registerResult.waiting = {};
  for (const fn of waitingHandlers) fn();
};

function setVisibility(state: 'visible' | 'hidden') {
  Object.defineProperty(document, 'visibilityState', { configurable: true, value: state });
}
const touch = () => window.dispatchEvent(new Event('pointerdown'));
const settle = () => vi.advanceTimersByTimeAsync(0);
const goHidden = () => {
  setVisibility('hidden');
  document.dispatchEvent(new Event('visibilitychange'));
};
const goVisible = () => {
  setVisibility('visible');
  document.dispatchEvent(new Event('visibilitychange'));
};

describe('registerServiceWorker', () => {
  let reloadMock: ReturnType<typeof vi.fn>;
  let originalLocation: Location;
  // Track SUT-added listeners so a test that arms them but never fires them can't leak into the next.
  const tracked: Array<{ target: EventTarget; type: string; listener: EventListener }> = [];
  const realWindowAdd = window.addEventListener.bind(window);
  const realDocAdd = document.addEventListener.bind(document);

  beforeEach(() => {
    controllingHandlers.length = 0;
    waitingHandlers.length = 0;
    constructorCalls.length = 0;
    registerResult = {};
    wbRegister.mockClear();
    wbUpdate.mockClear();
    wbMessageSkipWaiting.mockClear();
    sessionStorage.clear();
    setVisibility('visible');

    tracked.length = 0;
    vi.spyOn(window, 'addEventListener').mockImplementation((type, listener, opts) => {
      if (type === 'vite:preloadError' || type === 'pagehide' || type === 'pointerdown' || type === 'keydown') tracked.push({ target: window, type, listener: listener as EventListener });
      return realWindowAdd(type, listener as EventListener, opts);
    });
    vi.spyOn(document, 'addEventListener').mockImplementation((type, listener, opts) => {
      if (type === 'visibilitychange') tracked.push({ target: document, type, listener: listener as EventListener });
      return realDocAdd(type, listener as EventListener, opts);
    });

    reloadMock = vi.fn();
    originalLocation = window.location;
    Object.defineProperty(window, 'location', {
      configurable: true,
      value: { ...originalLocation, reload: reloadMock },
    });

    // jsdom doesn't expose `navigator.serviceWorker`; the SUT's guard would
    // otherwise short-circuit. A controller means an earlier visit installed one.
    Object.defineProperty(navigator, 'serviceWorker', { configurable: true, value: { controller: {} } });

    vi.stubEnv('DEV', false);
    vi.stubEnv('VITE_MOCK_GRID_API', 'false');
    vi.stubEnv('VITE_MOCK_GAME_API', 'false');

    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllEnvs();
    for (const { target, type, listener } of tracked) target.removeEventListener(type, listener);
    vi.restoreAllMocks();
    Object.defineProperty(window, 'location', { configurable: true, value: originalLocation });
  });

  it("passes updateViaCache: 'none' to the Workbox registration", () => {
    registerServiceWorker();

    expect(constructorCalls).toHaveLength(1);
    expect(constructorCalls[0]!.scriptUrl).toBe('/sw.js');
    expect(constructorCalls[0]!.options).toMatchObject({ updateViaCache: 'none' });
  });

  async function playing() {
    const updates = registerServiceWorker();
    await settle();
    touch();
    return updates;
  }

  it('leaves a player who is playing alone', async () => {
    await playing();
    fireWaiting();
    expect(wbMessageSkipWaiting).not.toHaveBeenCalled();
  });

  it.each(['pointerdown', 'keydown'])('counts a %s as playing', async (type) => {
    registerServiceWorker();
    await settle();
    window.dispatchEvent(new Event(type));
    fireWaiting();
    expect(wbMessageSkipWaiting).not.toHaveBeenCalled();
  });

  it('switches at launch, before the player has touched anything, and reloads once', async () => {
    registerServiceWorker();
    await settle();
    fireWaiting();
    expect(wbMessageSkipWaiting).toHaveBeenCalledTimes(1);
    expect(reloadMock).not.toHaveBeenCalled();
    fireControlling();
    fireControlling();
    expect(reloadMock).toHaveBeenCalledTimes(1);
  });

  it('switches to a version that was already waiting at launch', async () => {
    registerResult = { waiting: {} };
    registerServiceWorker();
    await settle();
    expect(wbMessageSkipWaiting).toHaveBeenCalledTimes(1);
  });

  it('switches once the player leaves the app', async () => {
    await playing();
    fireWaiting();
    goHidden();
    expect(wbMessageSkipWaiting).toHaveBeenCalledTimes(1);
  });

  it('leaves the switch to the next page when this one is being reloaded', async () => {
    await playing();
    fireWaiting();
    window.dispatchEvent(new Event('pagehide'));
    goHidden();
    expect(wbMessageSkipWaiting).not.toHaveBeenCalled();
  });

  it('switches again once the browser brings back a page the player had left', async () => {
    await playing();
    fireWaiting();
    window.dispatchEvent(new Event('pagehide'));
    goHidden();
    goVisible();
    expect(wbMessageSkipWaiting).toHaveBeenCalledTimes(1);
  });

  it('asks again on return when the phone froze the app before the switch', async () => {
    await playing();
    fireWaiting();
    goHidden();
    wbMessageSkipWaiting.mockClear();
    goVisible();
    expect(wbMessageSkipWaiting).toHaveBeenCalledTimes(1);
    fireControlling();
    expect(reloadMock).toHaveBeenCalledTimes(1);
  });

  it('looks for a new version each time the app comes back, and switches before the next touch', async () => {
    await playing();
    goHidden();
    expect(wbUpdate).not.toHaveBeenCalled();
    goVisible();
    expect(wbUpdate).toHaveBeenCalledTimes(1);
    fireWaiting();
    expect(wbMessageSkipWaiting).toHaveBeenCalledTimes(1);
  });

  it('looks every half hour while the app stays on screen, and survives being offline', async () => {
    wbUpdate.mockRejectedValueOnce(new Error('offline'));
    await playing();
    await vi.advanceTimersByTimeAsync(60 * 60_000);
    expect(wbUpdate).toHaveBeenCalledTimes(2);
    setVisibility('hidden');
    await vi.advanceTimersByTimeAsync(60 * 60_000);
    expect(wbUpdate).toHaveBeenCalledTimes(2);
  });

  it('switches when the player moves to another screen', async () => {
    const updates = await playing();
    updates.screenChanged();
    expect(wbMessageSkipWaiting).not.toHaveBeenCalled();
    fireWaiting();
    updates.screenChanged();
    expect(wbMessageSkipWaiting).toHaveBeenCalledTimes(1);
  });

  it('switches before the first touch where there is no grid, whatever the mouse does', async () => {
    registerServiceWorker();
    await settle();
    window.dispatchEvent(new Event('pointermove'));
    fireWaiting();
    expect(wbMessageSkipWaiting).toHaveBeenCalledTimes(1);
  });

  describe('with a grid on screen', () => {
    const HOUR = 60 * 60_000;
    async function withGrid(gridOnScreen = () => true) {
      const updates = registerServiceWorker({ gridOnScreen });
      await settle();
      return updates;
    }

    it('never reloads in front of a player who comes back to their grid, touched or not', async () => {
      await withGrid();
      goHidden();
      goVisible();
      fireWaiting();
      fireControlling();
      expect(wbMessageSkipWaiting).not.toHaveBeenCalled();
      expect(reloadMock).not.toHaveBeenCalled();
    });

    it('reloads once they leave the app, even when a phone froze it halfway the time before', async () => {
      await withGrid();
      fireWaiting();
      goHidden();
      expect(wbMessageSkipWaiting).toHaveBeenCalledTimes(1);
      goVisible();
      fireControlling();
      expect(reloadMock).not.toHaveBeenCalled();
      goHidden();
      expect(reloadMock).toHaveBeenCalledTimes(1);
    });

    it('waits when a move opens a grid, for the move that leaves it', async () => {
      let grid = true;
      const updates = await withGrid(() => grid);
      fireWaiting();
      updates.screenChanged();
      expect(wbMessageSkipWaiting).not.toHaveBeenCalled();
      grid = false;
      updates.screenChanged();
      expect(wbMessageSkipWaiting).toHaveBeenCalledTimes(1);
      fireControlling();
      expect(reloadMock).toHaveBeenCalledTimes(1);
    });

    it('reloads at once for a crash or a missing file', async () => {
      const updates = await withGrid();
      fireWaiting();
      updates.screenCrashed();
      expect(wbMessageSkipWaiting).toHaveBeenCalled();
      window.dispatchEvent(new Event('vite:preloadError'));
      await settle();
      expect(reloadMock).toHaveBeenCalledTimes(1);
    });

    it('does not wait for ever behind a grid nobody has touched for an hour', async () => {
      await withGrid();
      fireWaiting();
      await vi.advanceTimersByTimeAsync(HOUR - 60_000);
      touch();
      await vi.advanceTimersByTimeAsync(HOUR - 60_000);
      expect(wbMessageSkipWaiting).not.toHaveBeenCalled();
      await vi.advanceTimersByTimeAsync(HOUR);
      expect(wbMessageSkipWaiting).toHaveBeenCalled();
    });

    it.each(['pointermove', 'wheel'])('takes a %s for a player who is there', async (type) => {
      await withGrid();
      fireWaiting();
      await vi.advanceTimersByTimeAsync(HOUR - 60_000);
      window.dispatchEvent(new Event(type));
      await vi.advanceTimersByTimeAsync(HOUR - 60_000);
      expect(wbMessageSkipWaiting).not.toHaveBeenCalled();
    });

    it('counts the hour again from the return to the app', async () => {
      await withGrid();
      goHidden();
      await vi.advanceTimersByTimeAsync(3 * HOUR);
      goVisible();
      fireWaiting();
      expect(wbMessageSkipWaiting).not.toHaveBeenCalled();
    });
  });

  it('fetches and loads a fix at once when the screen has crashed', async () => {
    const updates = await playing();
    updates.screenCrashed();
    expect(wbUpdate).toHaveBeenCalledTimes(1);
    expect(reloadMock).not.toHaveBeenCalled();
    fireWaiting();
    fireControlling();
    expect(reloadMock).toHaveBeenCalledTimes(1);
  });

  it('waits for a safe moment when another tab switched the version', async () => {
    const updates = await playing();
    fireControlling();
    expect(reloadMock).not.toHaveBeenCalled();
    updates.screenChanged();
    expect(reloadMock).toHaveBeenCalledTimes(1);
  });

  it('does not reload when the first ever worker takes over', async () => {
    Object.defineProperty(navigator, 'serviceWorker', { configurable: true, value: {} });
    registerServiceWorker();
    await settle();
    fireControlling();
    expect(reloadMock).not.toHaveBeenCalled();
  });

  // two microtask ticks needed: finally() on wb.update() settles asynchronously
  it('updates the SW then reloads once on vite:preloadError', async () => {
    registerServiceWorker();
    window.dispatchEvent(new Event('vite:preloadError'));
    await Promise.resolve();
    await Promise.resolve();
    expect(wbUpdate).toHaveBeenCalledTimes(1);
    expect(reloadMock).toHaveBeenCalledTimes(1);
  });

  it('suppresses a second preloadError within the reload window', async () => {
    registerServiceWorker();
    window.dispatchEvent(new Event('vite:preloadError'));
    await Promise.resolve();
    await Promise.resolve();
    expect(reloadMock).toHaveBeenCalledTimes(1);

    vi.advanceTimersByTime(9000);
    window.dispatchEvent(new Event('vite:preloadError'));
    await Promise.resolve();
    await Promise.resolve();
    expect(reloadMock).toHaveBeenCalledTimes(1);
    expect(wbUpdate).toHaveBeenCalledTimes(1);
  });

  it('allows a reload again after the window elapses', async () => {
    registerServiceWorker();
    window.dispatchEvent(new Event('vite:preloadError'));
    await Promise.resolve();
    await Promise.resolve();
    expect(reloadMock).toHaveBeenCalledTimes(1);

    vi.advanceTimersByTime(11_000);
    window.dispatchEvent(new Event('vite:preloadError'));
    await Promise.resolve();
    await Promise.resolve();
    expect(wbUpdate).toHaveBeenCalledTimes(2);
  });

  it('skips registration when VITE_MOCK_GRID_API is true', () => {
    vi.stubEnv('VITE_MOCK_GRID_API', 'true');
    registerServiceWorker();
    expect(constructorCalls).toHaveLength(0);
  });

  it('skips registration when VITE_MOCK_GAME_API is true', () => {
    vi.stubEnv('VITE_MOCK_GAME_API', 'true');
    registerServiceWorker();
    expect(constructorCalls).toHaveLength(0);
  });
});
