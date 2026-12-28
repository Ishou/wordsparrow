import { useCallback, useEffect, useRef } from 'react';

/** The grid cell that last had the cursor, for controls that borrow the focus and give it back. */
export function useLastCell(): () => HTMLElement | null {
  const cell = useRef<HTMLElement | null>(null);
  useEffect(() => {
    const note = ({ target }: { readonly target: EventTarget | null }) => {
      if (target instanceof HTMLElement && target.dataset.cellKind) cell.current = target;
    };
    note({ target: document.activeElement });
    document.addEventListener('focusin', note);
    return () => document.removeEventListener('focusin', note);
  }, []);
  return useCallback(() => (cell.current?.isConnected ? cell.current : null), []);
}
