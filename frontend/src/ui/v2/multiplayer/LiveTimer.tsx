import { useEffect, useState } from 'react';
import { formatClock } from '@/ui/lib/formatClock';
import { TimeLabel } from '@/ui/play/TimeLabel';

// ADR-0072 co-op timer: ticks against the server start instant, freezes at `frozenAtMs` (mirrors prod TimerPill).

const SECOND_MS = 1000;

const format = (elapsedMs: number): string => formatClock(elapsedMs / 1000);

export interface LiveTimerProps {
  // Server-emitted `gameStarted.startedAt` ISO instant; ticks against it.
  readonly startedAt: string;
  // How far this device's clock is ahead of the server's; measured in a race only.
  readonly aheadMs?: number;
  // Frozen duration in ms (COMPLETED); renders fixed and stops ticking.
  readonly frozenAtMs?: number;
  // Deterministic override for tests.
  readonly fixedElapsedMs?: number;
}

export function LiveTimer({ startedAt, aheadMs = 0, frozenAtMs, fixedElapsedMs }: LiveTimerProps) {
  const [elapsedMs, setElapsedMs] = useState<number>(() => {
    if (fixedElapsedMs !== undefined) return fixedElapsedMs;
    if (frozenAtMs !== undefined) return frozenAtMs;
    return Date.now() - new Date(startedAt).getTime() - aheadMs;
  });

  useEffect(() => {
    if (fixedElapsedMs !== undefined) {
      setElapsedMs(fixedElapsedMs);
      return;
    }
    if (frozenAtMs !== undefined) {
      setElapsedMs(frozenAtMs);
      return;
    }
    const startMs = new Date(startedAt).getTime() + aheadMs;
    setElapsedMs(Date.now() - startMs);
    const id = setInterval(() => setElapsedMs(Date.now() - startMs), SECOND_MS);
    return () => clearInterval(id);
  }, [startedAt, aheadMs, frozenAtMs, fixedElapsedMs]);

  return <TimeLabel label={format(elapsedMs)} />;
}
