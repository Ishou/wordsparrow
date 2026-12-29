import { useCallback, useEffect, useRef } from 'react';
import {
  NOOP_ANALYTICS,
  trackSoloGridFinished,
  trackSoloGridResumed,
  trackSoloGridStarted,
  type AnalyticsPort,
  type GridSize,
} from '@/application/analytics';

export interface SoloGridAnalyticsOptions {
  readonly analytics?: AnalyticsPort;
  readonly grid: GridSize;
  // The grid already held letters when it opened: its start was counted on an earlier visit.
  readonly resumed: boolean;
  readonly finished: boolean;
  readonly seconds: () => number;
}

/** Reports a solo grid's start or resume, then its finish, once each per visit; call the returned function on every player action. */
export function useSoloGridAnalytics({
  analytics = NOOP_ANALYTICS,
  grid,
  resumed,
  finished,
  seconds,
}: SoloGridAnalyticsOptions): () => void {
  const actedRef = useRef(false);
  const finishedRef = useRef(false);
  const { width, height, custom, authored } = grid;

  useEffect(() => {
    if (!finished || finishedRef.current) return;
    finishedRef.current = true;
    trackSoloGridFinished(analytics, { width, height, custom, authored }, seconds());
  }, [analytics, finished, width, height, custom, authored, seconds]);

  return useCallback(() => {
    if (actedRef.current) return;
    actedRef.current = true;
    const track = resumed ? trackSoloGridResumed : trackSoloGridStarted;
    track(analytics, { width, height, custom, authored });
  }, [analytics, resumed, width, height, custom, authored]);
}
