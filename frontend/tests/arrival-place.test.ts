import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { countPlace, trackGroupGridStarted, trackSoloGridFinished, trackSoloGridResumed, trackSoloGridStarted } from '@/application/analytics';
import { createPlaceSender, takeArrivalPlace } from '@/infrastructure/analytics/arrivalPlace';

const grid = { width: 11, height: 9 };
const address = () => window.location.pathname + window.location.search + window.location.hash;

function arriveAt(path: string): string | null {
  window.history.replaceState({ kept: true }, '', path);
  return takeArrivalPlace();
}

function loadedBy(type: string, referrer = ''): void {
  vi.stubGlobal('performance', { getEntriesByType: () => [{ type }] });
  vi.spyOn(document, 'referrer', 'get').mockReturnValue(referrer);
}

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  window.history.replaceState(null, '', '/');
});

describe('takeArrivalPlace', () => {
  it.each([
    ['/?de=essai', 'essai', '/'],
    ['/play?date=2026-12-01&de=essai', 'essai', '/play?date=2026-12-01'],
    ['/play?de=essai&date=2026-12-01#haut', 'essai', '/play?date=2026-12-01#haut'],
    ['/grilles?a=x%20y+z&de=essai&b', 'essai', '/grilles?a=x%20y+z&b'],
    ['/?de=essai&de=autre', 'essai', '/'],
    ['/?de=essai-2', 'essai-2', '/'],
  ])('takes the place out of %s and leaves the rest as it was', (path, place, left) => {
    expect(arriveAt(path)).toBe(place);
    expect(address()).toBe(left);
    expect(window.history.state).toEqual({ kept: true });
  });

  it.each(['/?de=', '/?de', '/?de=ESSAI', '/?de=abcdefghijklmnopq', '/?de=a%20b', '/?de=<b>'])('ignores %s, but still takes it out', (path) => {
    expect(arriveAt(path)).toBeNull();
    expect(address()).toBe('/');
  });

  it('does not touch an address without a place', () => {
    const replace = vi.spyOn(window.history, 'replaceState');
    window.history.pushState(null, '', '/play?date=2026-12-01&mode=demain');
    expect(takeArrivalPlace()).toBeNull();
    expect(replace).not.toHaveBeenCalled();
    replace.mockRestore();
  });

  it('calls a first page under /join/ an invitation, unless its address names a place', () => {
    loadedBy('navigate');
    expect(arriveAt('/join/VALUE')).toBe('invitation');
    expect(arriveAt('/join/VALUE?de=essai')).toBe('essai');
    expect(arriveAt('/join')).toBeNull();
  });

  it.each(['', 'https://chat.example/', 'android-app://com.chat.example/', 'https://mail.google.com/'])('counts an invitation opened from a conversation (referrer « %s »)', (referrer) => {
    loadedBy('navigate', referrer);
    expect(arriveAt('/join/VALUE')).toBe('invitation');
  });

  it('counts an arrival when the browser says nothing of it, or drew the page ahead of time', () => {
    vi.stubGlobal('performance', { getEntriesByType: () => [] });
    expect(arriveAt('/join/VALUE')).toBe('invitation');
    expect(arriveAt('/papier')).toBe('papier');
    loadedBy('prerender');
    expect(arriveAt('/join/VALUE')).toBe('invitation');
  });

  it.each(['reload', 'back_forward'])('counts an invitation once, not again when its page is loaded by %s', (type) => {
    loadedBy(type, 'https://chat.example/');
    expect(arriveAt('/join/VALUE')).toBeNull();
  });

  it.each([`${window.location.origin}/`, 'https://accounts.google.com/', 'https://appleid.apple.com/'])('takes the page of an invitation opened from the site or after signing in (%s) for no arrival', (referrer) => {
    loadedBy('navigate', referrer);
    expect(arriveAt('/join/VALUE')).toBeNull();
  });

  it('counts the address typed from a sheet apart from the places named by its QR code', () => {
    loadedBy('navigate');
    expect(arriveAt('/papier')).toBe('papier');
    expect(arriveAt('/papier/12')).toBe('papier');
    expect(arriveAt('/papier/12?de=essai')).toBe('essai');
    expect(arriveAt('/papiers')).toBeNull();
  });

  it.each(['reload', 'back_forward'])('counts no second arrival when a sheet’s page is loaded by %s', (type) => {
    loadedBy('navigate');
    expect(arriveAt('/papier/12?de=essai')).toBe('essai');
    loadedBy(type);
    expect(takeArrivalPlace()).toBeNull();
  });

  it.each([window.location.origin, 'https://auth.example/'])('takes a sheet’s page opened from %s for no typed address', (referrer) => {
    loadedBy('navigate', referrer);
    expect(arriveAt('/papier/12')).toBeNull();
  });
});

describe('countPlace', () => {
  const setup = (place: string | null) => {
    const trackEvent = vi.fn();
    const sent: string[] = [];
    return { sent, trackEvent, analytics: countPlace({ trackEvent }, place, (at, step) => sent.push(`${at} ${step}`)) };
  };

  it('counts the arrival, the first start and the first finish, once each', () => {
    const { analytics, sent, trackEvent } = setup('essai');
    expect(sent).toEqual(['essai arrived']);
    for (let i = 0; i < 2; i += 1) {
      trackSoloGridStarted(analytics, grid);
      trackSoloGridFinished(analytics, grid, 60);
      trackGroupGridStarted(analytics, grid, 'race');
    }
    expect(sent).toEqual(['essai arrived', 'essai started', 'essai finished']);
    expect(trackEvent).toHaveBeenCalledTimes(6);
    expect(JSON.stringify(trackEvent.mock.calls)).not.toContain('essai');
  });

  it('does not count the finish of a grid started on an earlier visit', () => {
    const { analytics, sent } = setup('essai');
    trackSoloGridResumed(analytics, grid);
    trackSoloGridFinished(analytics, grid, 60);
    expect(sent).toEqual(['essai arrived']);
  });

  it('counts nothing for someone who came by themselves', () => {
    const { analytics, sent } = setup(null);
    trackSoloGridStarted(analytics, grid);
    expect(sent).toEqual([]);
  });
});

describe('createPlaceSender', () => {
  const fetch = vi.fn<(url: string, init: RequestInit) => Promise<Response>>();
  beforeEach(() => {
    fetch.mockReset().mockResolvedValue(new Response(null));
    vi.stubGlobal('fetch', fetch);
  });

  it('sends the place and the step to its own site, with nothing about the visitor or the page', () => {
    window.history.replaceState(null, '', '/join/VALUE');
    createPlaceSender({ url: 'https://analytics.example/', siteId: '2' }, () => true)('essai', 'arrived');
    const [url, init] = fetch.mock.calls[0];
    expect(url).toBe('https://analytics.example/matomo.php');
    const body = Object.fromEntries(init.body as URLSearchParams);
    expect(body).toEqual({ idsite: '2', rec: '1', send_image: '0', url: window.location.origin, e_c: 'place', e_a: 'essai', e_n: 'arrived' });
    expect(init).toMatchObject({ method: 'POST', credentials: 'omit', referrerPolicy: 'no-referrer' });
  });

  it('sends nothing without a site number, nor for a player who objects', () => {
    createPlaceSender(null, () => true)('essai', 'arrived');
    createPlaceSender({ url: 'https://analytics.example', siteId: '2' }, () => false)('essai', 'arrived');
    expect(fetch).not.toHaveBeenCalled();
  });

  it('leaves a failed count alone', async () => {
    fetch.mockRejectedValue(new Error('blocked'));
    expect(() => createPlaceSender({ url: 'https://analytics.example', siteId: '2' }, () => true)('essai', 'arrived')).not.toThrow();
    await Promise.resolve();
  });
});
