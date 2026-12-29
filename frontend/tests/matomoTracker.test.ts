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
  tracker.trackPageView('/');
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
  createMatomoTracker({ url: 'https://analytics.example', siteId: '1' }).trackPageView('/');
  expect(queued().some(([name, value]) => name === 'setReferrerUrl' && value === '')).toBe(cleared);
  vi.restoreAllMocks();
});

test('what is measured after matomo.js has replaced the queue still reaches it', () => {
  const tracker = createMatomoTracker({ url: 'https://analytics.example', siteId: '1' });
  tracker.trackPageView('/');
  const received: unknown[][] = [];
  (window as unknown as { _paq: { push(call: unknown[]): void } })._paq = { push: (call) => { received.push(call); } };
  tracker.trackEvent('frontend', 'grid_started:v1');
  tracker.trackPageView('/play');
  expect(received).toEqual([['trackEvent', 'frontend', 'grid_started:v1'], ['setCustomUrl', '/play'], ['trackPageView']]);
});

test('for a player who objects, matomo.js is never loaded and nothing is queued', () => {
  const tracker = createMatomoTracker({ url: 'https://analytics.example', siteId: '1' }, () => false);
  tracker.trackPageView('/');
  tracker.trackEvent('frontend', 'grid_started:v1');
  vi.runAllTimers();
  expect(document.querySelector('script[data-matomo]')).toBeNull();
  expect(window._paq).toBeUndefined();
});

test('objecting during the visit holds what matomo.js would send by itself, until the next load', () => {
  let allowed = true;
  const tracker = createMatomoTracker({ url: 'https://analytics.example', siteId: '1' }, () => allowed);
  tracker.trackPageView('/');
  const before = queued().length;
  allowed = false;
  tracker.stop();
  tracker.trackEvent('frontend', 'grid_started:v1');
  allowed = true;
  tracker.trackEvent('frontend', 'grid_finished:v1');
  expect(queued().slice(before)).toEqual([['disableHeartBeatTimer'], ['requireConsent']]);
});

test('objecting before matomo.js has loaded keeps it from loading', () => {
  const tracker = createMatomoTracker({ url: 'https://analytics.example', siteId: '1' });
  tracker.trackPageView('/');
  tracker.stop();
  vi.runAllTimers();
  expect(document.querySelector('script[data-matomo]')).toBeNull();
});
