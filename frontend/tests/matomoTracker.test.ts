import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { createMatomoTracker } from '@/infrastructure/analytics/matomoTracker';

beforeEach(() => {
  vi.useFakeTimers();
  document.head.innerHTML = '';
  delete (window as unknown as { _paq?: unknown[] })._paq;
});

afterEach(() => {
  vi.useRealTimers();
});

test('queues _paq synchronously but injects matomo.js only after idle', () => {
  const tracker = createMatomoTracker({ url: 'https://analytics.example', siteId: '1' });
  // _paq is configured synchronously
  expect((window as unknown as { _paq: unknown[] })._paq.length).toBeGreaterThan(0);
  // script not yet injected
  expect(document.querySelector('script[data-matomo="1"]')).toBeNull();
  // after idle/timer flush it is
  vi.runAllTimers();
  expect(document.querySelector('script[data-matomo="1"]')).not.toBeNull();
  expect(tracker).toBeDefined();
});

const queued = () => (window as unknown as { _paq: unknown[][] })._paq;

test('an event sent before the first page view does not carry the address of the page', () => {
  window.history.pushState({}, '', '/join/VALUE');
  createMatomoTracker({ url: 'https://analytics.example', siteId: '1' }).trackEvent('frontend', 'offer_viewed:v1');
  const names = queued().map(([name]) => name);
  expect(names.indexOf('setCustomUrl')).toBeGreaterThan(-1);
  expect(names.indexOf('setCustomUrl')).toBeLessThan(names.indexOf('trackEvent'));
  expect(JSON.stringify(queued())).not.toContain('VALUE');
  window.history.pushState({}, '', '/');
});

test.each([
  [`${window.location.origin}/join/VALUE`, true],
  ['https://elsewhere.example/', false],
  ['', false],
])('with the previous page %s, clears it only when it is ours', (previous, cleared) => {
  vi.spyOn(document, 'referrer', 'get').mockReturnValue(previous);
  createMatomoTracker({ url: 'https://analytics.example', siteId: '1' });
  expect(queued().some(([name, value]) => name === 'setReferrerUrl' && value === '')).toBe(cleared);
  vi.restoreAllMocks();
});

test('what is measured after matomo.js has replaced the queue still reaches it', () => {
  const tracker = createMatomoTracker({ url: 'https://analytics.example', siteId: '1' });
  const received: unknown[][] = [];
  (window as unknown as { _paq: { push(call: unknown[]): void } })._paq = { push: (call) => { received.push(call); } };
  tracker.trackEvent('frontend', 'grid_started:v1');
  tracker.trackPageView('/play');
  expect(received).toEqual([['trackEvent', 'frontend', 'grid_started:v1'], ['setCustomUrl', '/play'], ['trackPageView']]);
});
