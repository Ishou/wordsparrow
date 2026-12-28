import { useEffect } from 'react';
import { RouterProvider, useRouterState } from '@tanstack/react-router';
import { useAuth } from './components/auth';
import type { AppRouter } from './router';

export function App({ router, onReady }: { router: AppRouter; /** The page and the player are known. */ onReady?: () => void }) {
  const drawn = useRouterState({ router, select: (state) => state.resolvedLocation !== undefined });
  const ready = useAuth().status !== 'loading' && drawn;
  useEffect(() => {
    if (ready) onReady?.();
  }, [ready, onReady]);
  return <RouterProvider router={router} />;
}
