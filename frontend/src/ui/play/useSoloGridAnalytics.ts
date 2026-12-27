import { useCallback, useEffect, useRef } from 'react';
import {
  NOOP_ANALYTICS,
  trackSoloGridFinished,
  trackSoloGridStarted,
  type AnalyticsPort,
  type GridSize,
} from '@/application/analytics';

export interface SoloGridAnalyticsOptions {
  readonly analytics?: AnalyticsPort;
  readonly grid: GridSize;
  // A grid that already holds letters was counted as started on an earlier visit.
  readonly resumed: boolean;
  readonly finished: boolean;
  readonly seconds: number;
}

/** Reports a solo grid's start and finish once each; call the returned function on every player action. */
export function useSoloGridAnalytics({
  analytics = NOOP_ANALYTICS,
  grid,
  resumed,
  finished,
  seconds,
}: SoloGridAnalyticsOptions): () => void {
  const startedRef = useRef(resumed);
  const finishedRef = useRef(false);
  const { width, height, custom } = grid;

  useEffect(() => {
    if (!finished || finishedRef.current) return;
    finishedRef.current = true;
    trackSoloGridFinished(analytics, { width, height, custom }, seconds);
  }, [analytics, finished, width, height, custom, seconds]);

  return useCallback(() => {
    if (startedRef.current) return;
    startedRef.current = true;
    trackSoloGridStarted(analytics, { width, height, custom });
  }, [analytics, width, height, custom]);
}
