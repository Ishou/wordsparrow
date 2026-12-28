import type { MouseEvent } from 'react';
import { useCanGoBack, useNavigate, useRouter } from '@tanstack/react-router';

// Cold entries (deep link, PWA launch, the load ending an OAuth round-trip) sit at history index 0, where the Link's own absolute destination is the only safe Retour.
export function useBackNavigation(): (event: MouseEvent<HTMLAnchorElement>) => void {
  const router = useRouter();
  const canGoBack = useCanGoBack();
  return (event) => {
    if (!canGoBack || event.defaultPrevented) return;
    if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    router.history.back();
  };
}

/** The same, for a button. */
export function useGoBack(): () => void {
  const router = useRouter();
  const navigate = useNavigate();
  const canGoBack = useCanGoBack();
  return () => {
    if (canGoBack) router.history.back();
    else void navigate({ to: '/', replace: true });
  };
}
