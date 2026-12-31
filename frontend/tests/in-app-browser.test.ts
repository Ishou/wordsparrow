import { describe, expect, it } from 'vitest';
import { isInAppBrowser } from '@/ui/lib/inAppBrowser';

const IPHONE = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko)';
const ANDROID = 'Mozilla/5.0 (Linux; Android 15; Pixel 7';
const CHROME = 'AppleWebKit/537.36 (KHTML, like Gecko)';

describe('isInAppBrowser', () => {
  it.each([
    ['Facebook on an iPhone', `${IPHONE} Mobile/15E148 [FBAN/FBIOS;FBAV/500.0.0.0;FBDV/iPhone15,2]`],
    ['Messenger on Android', `${ANDROID}; wv) ${CHROME} Version/4.0 Chrome/140.0.0.0 Mobile Safari/537.36 [FB_IAB/Orca-Android;FBAV/500.0.0.0;]`],
    ['Instagram on an iPhone', `${IPHONE} Mobile/15E148 Instagram 380.0.0.0 (iPhone15,2; iOS 18_5; fr_FR)`],
    ['Line on an iPhone', `${IPHONE} Mobile/15E148 Safari Line/15.0.0`],
    ['any app that shows pages itself, on Android', `${ANDROID} Build/AP3A; wv) ${CHROME} Version/4.0 Chrome/140.0.0.0 Mobile Safari/537.36`],
    ['any app that shows pages itself, on an iPhone', `${IPHONE} Mobile/15E148`],
  ])('is true for %s', (_app, userAgent) => {
    expect(isInAppBrowser({ userAgent })).toBe(true);
  });

  it.each([
    ['Safari, also opened over an app', `${IPHONE} Version/18.5 Mobile/15E148 Safari/604.1`],
    ['Chrome on an iPhone', `${IPHONE} CriOS/140.0.0.0 Mobile/15E148 Safari/604.1`],
    ['Chrome on Android, also opened over an app', `${ANDROID}) ${CHROME} Chrome/140.0.0.0 Mobile Safari/537.36`],
    ['Firefox on Android', 'Mozilla/5.0 (Android 15; Mobile; rv:140.0) Gecko/140.0 Firefox/140.0'],
    ['Firefox on a Mac', 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10.15; rv:140.0) Gecko/20100101 Firefox/140.0'],
    ['Chrome on Windows', `Mozilla/5.0 (Windows NT 10.0; Win64; x64) ${CHROME} Chrome/140.0.0.0 Safari/537.36`],
  ])('is false for %s', (_browser, userAgent) => {
    expect(isInAppBrowser({ userAgent })).toBe(false);
  });

  it('is false for the site on the home screen of an iPhone, whose name is the same', () => {
    expect(isInAppBrowser({ userAgent: `${IPHONE} Mobile/15E148`, standalone: true })).toBe(false);
  });
});
