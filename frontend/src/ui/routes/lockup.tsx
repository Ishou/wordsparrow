import { createRoute, lazyRouteComponent } from '@tanstack/react-router';
import { Route as AppLayoutRoute } from './app-layout';

export const Route = createRoute({
  getParentRoute: () => AppLayoutRoute,
  path: 'lockup',
  // A static import would ship the screen to players even though router.ts registers the route in DEV only (ADR-0072).
  component: import.meta.env.DEV ? lazyRouteComponent(() => import('@/ui/play/LockupScreen'), 'LockupScreen') : undefined,
});
