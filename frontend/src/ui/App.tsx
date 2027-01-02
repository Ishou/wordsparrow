import { useEffect } from 'react';
import { RouterProvider, useRouterState } from '@tanstack/react-router';
import { useAuth } from './components/auth';
import type { AppRouter } from './router';

interface AppProps {
  readonly router: AppRouter;
  /** The page and the player are known. */
  readonly onReady?: () => void;
  /** The prerendered page, kept until the router has one to draw: the screen would be empty in between. */
  readonly before?: readonly Node[];
}

export function App({ router, onReady, before = [] }: AppProps) {
  const blank = useRouterState({ router, select: (state) => state.matches.length === 0 });
  const drawn = useRouterState({ router, select: (state) => state.resolvedLocation !== undefined });
  const ready = useAuth().status !== 'loading' && drawn;
  useEffect(() => {
    if (ready) onReady?.();
  }, [ready, onReady]);
  return (
    <>
      {blank && before.length > 0 ? <div data-prerendered="" style={{ display: 'contents' }} ref={(it) => it?.append(...before)} /> : null}
      <RouterProvider router={router} />
    </>
  );
}
