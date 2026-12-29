import { createLoaderRetryPolicy } from './loaderRetryPolicy';

/** How long failures stay unsaid: a deploy takes the server away for less. */
export const QUIET_MS = 45_000;
const SLOW_MS = 30_000;

export interface KeepAskingOptions<T> {
  readonly ask: () => Promise<T>;
  readonly onAnswer: (answer: T) => void;
  /** Whether asking again may help; anything else goes to `onFailure`. */
  readonly passes: (cause: unknown) => boolean;
  readonly onFailure: () => void;
  /** The tab or the network is back while no answer was there; asking has stopped, start over. */
  readonly onBack: () => void;
}

/** Asks until the server answers: often at first, then slowly, never from a hidden tab. Returns what stops it. */
export function keepAsking<T>({ ask, onAnswer, passes, onFailure, onBack }: KeepAskingOptions<T>): () => void {
  const pauses = createLoaderRetryPolicy({ firstBackoffMs: 1_000, maxAutoRetries: 8, incidentResetMs: Infinity, dedupWindowMs: 0 });
  let timer: ReturnType<typeof setTimeout> | undefined;
  let missed = false;
  let stopped = false;

  const attempt = () => {
    if (document.visibilityState === 'hidden') return;
    missed = false;
    send();
  };
  const send = () => void ask().then(
    (answer) => { stop(); onAnswer(answer); },
    (cause: unknown) => {
      if (stopped) return;
      if (!passes(cause)) { stop(); onFailure(); return; }
      missed = true;
      const pause = pauses.next()?.delayMs ?? SLOW_MS;
      // Spread out: every open page lost the server at the same instant.
      timer = setTimeout(attempt, (pause + 500) * (0.5 + Math.random()));
    },
  );
  const back = () => {
    if (!missed || document.visibilityState === 'hidden') return;
    stop();
    onBack();
  };
  const stop = () => {
    stopped = true;
    clearTimeout(timer);
    window.removeEventListener('online', back);
    document.removeEventListener('visibilitychange', back);
  };

  window.addEventListener('online', back);
  document.addEventListener('visibilitychange', back);
  send();
  return stop;
}
