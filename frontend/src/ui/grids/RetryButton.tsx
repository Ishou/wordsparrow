import { useLayoutEffect, useRef, type RefObject } from 'react';
import { t } from '@/ui/i18n';
import { textButton } from '@/ui/page/pageStyles';

/** « Réessayer »; when it goes away with the focus on it, `heading` takes it, or the page's title if that one goes too. */
export function RetryButton({ onRetry, heading }: { readonly onRetry: () => void; readonly heading: RefObject<HTMLHeadingElement | null> }) {
  const button = useRef<HTMLButtonElement>(null);
  useLayoutEffect(() => {
    const own = button.current;
    const title = heading.current;
    return () => {
      if (!own || document.activeElement !== own) return;
      // Only once the change is made is it known whether the heading stays.
      queueMicrotask(() => (title?.isConnected ? title : document.querySelector<HTMLElement>('main h1'))?.focus({ preventScroll: true }));
    };
  }, [heading]);
  return <button ref={button} type="button" className={textButton} onClick={onRetry}>{t('common.retry')}</button>;
}
