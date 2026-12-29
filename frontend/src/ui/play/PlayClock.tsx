import { useEffect, useState, useSyncExternalStore } from 'react';
import { formatClock } from '@/ui/lib/formatClock';
import { TimeLabel } from './TimeLabel';

/** The time spent on a grid, in seconds. Only its label follows it: the grid is not redrawn every second. */
export interface PlayClock {
  readonly now: () => number;
  readonly set: (seconds: number) => void;
  readonly subscribe: (changed: () => void) => () => void;
}

function createPlayClock(start: number): PlayClock {
  let seconds = start;
  const listeners = new Set<() => void>();
  return {
    now: () => seconds,
    set: (next) => {
      seconds = next;
      listeners.forEach((changed) => changed());
    },
    subscribe: (changed) => {
      listeners.add(changed);
      return () => listeners.delete(changed);
    },
  };
}

export function usePlayClock(start: () => number): PlayClock {
  const [clock] = useState(() => createPlayClock(start()));
  return clock;
}

export function useTicking(clock: PlayClock, running: boolean): void {
  useEffect(() => {
    if (!running) return;
    const id = window.setInterval(() => clock.set(clock.now() + 1), 1000);
    return () => window.clearInterval(id);
  }, [clock, running]);
}

export function PlayClockLabel({ clock }: { readonly clock: PlayClock }) {
  return <TimeLabel label={formatClock(useSyncExternalStore(clock.subscribe, clock.now))} />;
}
