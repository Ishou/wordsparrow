import { useEffect, useRef, type RefObject } from 'react';

/** The button leaves with the claim: whoever was on it is brought back to the title. */
export function useTitleAfterClaim(claimable: boolean): RefObject<HTMLHeadingElement | null> {
  const title = useRef<HTMLHeadingElement>(null);
  const wasClaimable = useRef(claimable);
  useEffect(() => {
    if (wasClaimable.current && !claimable && document.activeElement === document.body) title.current?.focus({ preventScroll: true });
    wasClaimable.current = claimable;
  }, [claimable]);
  return title;
}
