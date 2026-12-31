const NAMED = /\bFBA[NV]\/|\bInstagram\b|\bLine\/|; wv\)/;
const APPLE = /\b(?:iPhone|iPad|Macintosh)\b/;

/** Whether an app shows this page itself, where Google refuses to sign anybody in. Safari names itself; an iPhone app does not, nor does a site put on the home screen (`standalone`), where Google works. */
export function isInAppBrowser({ userAgent, standalone }: { readonly userAgent: string; readonly standalone?: boolean } = navigator): boolean {
  return NAMED.test(userAgent) || (APPLE.test(userAgent) && userAgent.includes('AppleWebKit/') && !userAgent.includes('Safari/') && !standalone);
}
