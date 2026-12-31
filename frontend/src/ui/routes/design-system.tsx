import { createRoute, lazyRouteComponent } from '@tanstack/react-router';
import { Route as AppLayoutRoute } from './app-layout';

export const Route = createRoute({
  getParentRoute: () => AppLayoutRoute,
  path: 'design-system',
  // Sanctioned app→module bridge (ADR-0072); a static import would ship it to players even though router.ts registers the route in DEV only.
  component: import.meta.env.DEV ? lazyRouteComponent(() => import('@/design-system/gallery/DesignSystemGallery'), 'DesignSystemGallery') : undefined,
});
