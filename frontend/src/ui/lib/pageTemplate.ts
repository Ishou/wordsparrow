import type { AnyRouter } from '@tanstack/react-router';

export const UNKNOWN_PAGE = '/404';

/** The route a path belongs to, as `/join/$code`: the value itself is never returned. */
export function pageTemplate(router: AnyRouter, pathname: string): string {
  const { foundRoute, routeParams } = router.getMatchedRoutes(pathname);
  // A parent route also answers for the paths under it; the router then keeps the rest under `**`.
  if (!foundRoute || '**' in routeParams) return UNKNOWN_PAGE;
  return foundRoute.fullPath;
}
