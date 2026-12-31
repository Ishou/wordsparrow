import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { Presence } from '@ark-ui/react/presence';
import { css, cx } from 'styled-system/css';
import { focusable } from '@/ui/home/homeStyles';
import { t } from '@/ui/i18n';

// Toast primitive — single-slot, imperative API. `show()` replaces the
// active toast (no stacking) so the user never has to dismiss a queue.
// Mounted via two pieces: `ToastProvider` carries the state at the root
// of the app, `<Toast />` is the surface that renders the active slot.
// Splitting them lets the provider live high in the tree (so any route
// can `useToast()`) while the rendered toast sits at the bottom of the
// shell where the fixed-position element is least likely to mask other
// chrome.
//
// Tone choices:
//   * info — neutral status (e.g. "Reconnexion…"). `role="status"` +
//     `aria-live="polite"` so screen readers announce after the user's
//     current task.
//   * error — failure (e.g. failed startGame). `role="alert"` +
//     `aria-live="assertive"` so SR clients interrupt the current
//     reading.
//
// Duration `null` = sticky (no auto-dismiss). Default 6000 ms —
// long enough to read a short French message, short enough that
// stale state never accumulates between user interactions. The
// timer resets on every `show()` and clears on unmount.

export type ToastTone = 'info' | 'error';

export interface ToastOptions {
  readonly text: string;
  readonly tone?: ToastTone;
  // ms; `null` disables auto-dismiss. Default: 6000.
  readonly duration?: number | null;
}

interface ActiveToast {
  readonly text: string;
  readonly tone: ToastTone;
  readonly duration: number | null;
  // Monotonic id — bumped on every `show` so the auto-dismiss timer
  // tied to a previous toast cannot kill the freshly-shown one.
  readonly id: number;
}

interface ToastApi {
  readonly show: (options: ToastOptions) => void;
  readonly dismiss: () => void;
  readonly active: ActiveToast | null;
}

const ToastContext = createContext<ToastApi | null>(null);

const DEFAULT_DURATION_MS = 6000;

export function ToastProvider({ children }: { readonly children: ReactNode }) {
  const [active, setActive] = useState<ActiveToast | null>(null);
  const idRef = useRef(0);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const clearTimer = useCallback(() => {
    if (timerRef.current !== null) {
      clearTimeout(timerRef.current);
      timerRef.current = null;
    }
  }, []);

  const show = useCallback((options: ToastOptions) => {
    clearTimer();
    idRef.current += 1;
    const id = idRef.current;
    const tone: ToastTone = options.tone ?? 'info';
    const duration =
      options.duration === undefined ? DEFAULT_DURATION_MS : options.duration;
    setActive({ text: options.text, tone, duration, id });
    if (duration !== null) {
      timerRef.current = setTimeout(() => {
        // Only clear if the id still matches — a later `show()` will
        // have superseded this timer's target toast.
        setActive((current) => (current && current.id === id ? null : current));
        timerRef.current = null;
      }, duration);
    }
  }, [clearTimer]);

  const dismiss = useCallback(() => {
    clearTimer();
    setActive(null);
  }, [clearTimer]);

  useEffect(() => () => { clearTimer(); }, [clearTimer]);

  const api = useMemo<ToastApi>(() => ({ show, dismiss, active }), [show, dismiss, active]);

  return <ToastContext.Provider value={api}>{children}</ToastContext.Provider>;
}

export function useToast(): { readonly show: (o: ToastOptions) => void; readonly dismiss: () => void } {
  const ctx = useContext(ToastContext);
  if (ctx == null) {
    // Defensive no-op so unit tests of leaf components don't have to
    // mount a provider. Mirrors `useAnnouncer`'s posture.
    return { show: () => undefined, dismiss: () => undefined };
  }
  return { show: ctx.show, dismiss: ctx.dismiss };
}

const containerStyles = css({
  position: 'fixed',
  // It lies over keys and buttons: a finger goes through its words.
  '@media (pointer: coarse)': { pointerEvents: 'none' },
  // Bottom-right is the conventional toast slot — out of the way of
  // the page's primary CTAs (which live in the upper half of the card
  // grid on Accueil and at the centre of the WaitingRoom).
  bottom: 'md',
  right: 'md',
  zIndex: 110,
  maxWidth: 'min(420px, calc(100vw - 2 * token(spacing.md)))',
  display: 'flex',
  alignItems: 'center',
  gap: '8px',
  padding: '4px 6px 4px 16px',
  fontFamily: 'wsUi',
  fontSize: '16px',
  fontWeight: 'bold',
  lineHeight: '22px',
  borderRadius: 'wsMessage',
  animation: 'wsMessageUp token(durations.passage) token(easings.arrive)',
  '&[data-state="closed"]': { animation: 'wsMessageDown token(durations.geste) token(easings.part) forwards' },
  boxShadow: 'wsMessage',
});

const infoStyles = css({ bg: 'ws.surface', color: 'ws.text' });
const errorStyles = css({ bg: 'ws.dangerSoft', color: 'ws.danger' });

const dismissButtonStyles = css({
  pointerEvents: 'auto',
  marginInlineStart: 'auto',
  flex: 'none',
  minWidth: '44px',
  minHeight: '44px',
  paddingInline: '10px',
  border: 0,
  borderRadius: 'wsControlSmall',
  bg: 'transparent',
  color: 'inherit',
  fontFamily: 'inherit',
  fontSize: '14px',
  fontWeight: 'black',
  cursor: 'pointer',
});

const textStyles = css({ margin: 0, paddingBlock: '8px' });

// Renders the active toast (or nothing). Consumers mount this inside
// the provider tree, typically once at the top of the app shell.
export function Toast() {
  const ctx = useContext(ToastContext);
  const active = ctx?.active ?? null;
  // Keeps its last words while it goes away.
  const [last, setLast] = useState(active);
  if (active !== null && active !== last) setLast(active);
  const shown = active ?? last;
  if (ctx == null || shown === null) return null;
  const isError = shown.tone === 'error';
  return (
    <Presence
      key={shown.id}
      present={active !== null}
      lazyMount
      unmountOnExit
      className={cx(containerStyles, isError ? errorStyles : infoStyles)}
      role={isError ? 'alert' : 'status'}
      aria-live={isError ? 'assertive' : 'polite'}
      data-testid="toast"
      data-tone={shown.tone}
    >
      <p className={textStyles}>{shown.text}</p>
      <button
        type="button"
        className={cx(dismissButtonStyles, focusable)}
        onClick={ctx.dismiss}
        aria-label={t('common.close')}
      >
        {t('common.close')}
      </button>
    </Presence>
  );
}
