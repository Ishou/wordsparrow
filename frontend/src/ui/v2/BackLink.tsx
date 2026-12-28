import type { ReactNode } from 'react';
import { Link, type LinkProps } from '@tanstack/react-router';
import { useBackNavigation } from '@/ui/lib/useBackNavigation';

export interface BackLinkProps {
  readonly to: LinkProps['to'];
  readonly className?: string;
  readonly children: ReactNode;
}

// A real Link, for middle-click and assistive tools; `to` replaces the page when there is no history to walk, or the next way back would return here.
export function BackLink({ to, className, children }: BackLinkProps) {
  const onBack = useBackNavigation();
  return (
    <Link to={to} replace onClick={onBack} className={className}>
      {children}
    </Link>
  );
}
