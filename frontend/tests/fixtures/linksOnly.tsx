import type { ReactNode } from 'react';
import { createRootRoute, createRouter, RouterContextProvider } from '@tanstack/react-router';

/** What a component with links needs to be drawn alone. */
export function LinksOnly({ children }: { readonly children: ReactNode }) {
  return <RouterContextProvider router={createRouter({ routeTree: createRootRoute() })}>{children}</RouterContextProvider>;
}
