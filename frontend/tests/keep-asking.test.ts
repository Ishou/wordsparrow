import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { keepAsking } from '@/ui/lib/keepAsking';

const see = (state: DocumentVisibilityState) => {
  vi.spyOn(document, 'visibilityState', 'get').mockReturnValue(state);
  document.dispatchEvent(new Event('visibilitychange'));
};

function start(passes = true) {
  const calls: number[] = [];
  const begun = Date.now();
  const ask = vi.fn(() => { calls.push(Date.now() - begun); return Promise.reject<string>(new Error('away')); });
  const on = { onAnswer: vi.fn(), onFailure: vi.fn(), onBack: vi.fn() };
  return { ask, calls, ...on, stop: keepAsking({ ask, passes: () => passes, ...on }) };
}

beforeEach(() => void vi.useFakeTimers());
afterEach(() => { vi.useRealTimers(); vi.restoreAllMocks(); });

it.each([0, 0.5, 0.999])('asks with growing pauses, then slowly (chance %s)', async (chance) => {
  vi.spyOn(Math, 'random').mockReturnValue(chance);
  const { calls, stop } = start();
  await vi.advanceTimersByTimeAsync(300_000);
  stop();
  const pauses = calls.slice(1).map((at, i) => at - calls[i]!);
  expect(pauses).toEqual([...pauses].sort((a, b) => a - b));
  expect(calls.filter((at) => at < 45_000).length).toBeLessThanOrEqual(10);
  expect(pauses.at(-1)).toBeGreaterThan(15_000);
});

it('does not ask at the same moment on every page', async () => {
  const pages = Array.from({ length: 20 }, () => start());
  await vi.advanceTimersByTimeAsync(20_000);
  pages.forEach(({ stop }) => stop());
  expect(new Set(pages.map(({ calls }) => calls[4])).size).toBeGreaterThan(10);
});

it('hands over the answer and asks no more', async () => {
  const { ask, onAnswer } = start();
  ask.mockResolvedValue('games');
  await vi.advanceTimersByTimeAsync(60_000);
  expect(onAnswer).toHaveBeenCalledExactlyOnceWith('games');
  expect(ask).toHaveBeenCalledTimes(2);
});

it('gives up at once on a refusal', async () => {
  const { ask, onFailure } = start(false);
  await vi.advanceTimersByTimeAsync(60_000);
  expect(ask).toHaveBeenCalledOnce();
  expect(onFailure).toHaveBeenCalledOnce();
});

it('is silent in a hidden tab, and starts over when it is seen again', async () => {
  const { ask, onBack } = start();
  await vi.advanceTimersByTimeAsync(0);
  see('hidden');
  await vi.advanceTimersByTimeAsync(120_000);
  window.dispatchEvent(new Event('online'));
  expect(ask).toHaveBeenCalledOnce();
  expect(onBack).not.toHaveBeenCalled();
  see('visible');
  see('visible');
  expect(onBack).toHaveBeenCalledOnce();
});

it('leaves a request on its way alone when the network returns', async () => {
  const { ask, onBack, stop } = start();
  ask.mockReturnValue(new Promise(() => {}));
  await vi.advanceTimersByTimeAsync(5_000);
  window.dispatchEvent(new Event('online'));
  see('visible');
  await vi.advanceTimersByTimeAsync(60_000);
  stop();
  expect(ask).toHaveBeenCalledTimes(2);
  expect(onBack).not.toHaveBeenCalled();
});

it('starts over when the network returns, unless stopped', async () => {
  const [going, stopped] = [start(), start()];
  await vi.advanceTimersByTimeAsync(0);
  stopped.stop();
  window.dispatchEvent(new Event('online'));
  expect(going.onBack).toHaveBeenCalledOnce();
  expect(stopped.onBack).not.toHaveBeenCalled();
});
