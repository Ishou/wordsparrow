import { useRouter } from '@tanstack/react-router';
import { useEffect, useState } from 'react';
import { t } from '@/ui/i18n';
import type { LoaderRetryPolicy } from '@/ui/lib/loaderRetryPolicy';
import { useAnnouncer } from '@/ui/components/a11y/Announcer';
import { NoticePage, WaitingPage } from '@/ui/page/NoticePage';

// Transient-loader-failure boundary body: silent instant retry, then capped backoff, then rests at « Réessayer » — never claims the resource doesn't exist (that's the not-found branch's job).

export interface LoaderRetryProps {
  readonly policy: LoaderRetryPolicy;
  // Shown during the silent instant retry. NOT a live region: the boundary remounts per attempt and must never re-announce.
  readonly silentText: string;
}

type Phase = 'silent' | 'retrying' | 'exhausted';

export function LoaderRetry({ policy, silentText }: LoaderRetryProps) {
  const router = useRouter();
  const { say: announce } = useAnnouncer();
  const [phase, setPhase] = useState<Phase>('silent');

  useEffect(() => {
    const decision = policy.next();
    // Announce from a scheduler task — Announcer.say flushSyncs, which React forbids inside lifecycle methods.
    if (decision == null) {
      setPhase('exhausted');
      const announcement = setTimeout(() => announce(t('v2.loader.announce.exhausted')), 0);
      return () => clearTimeout(announcement);
    }
    setPhase(decision.silent ? 'silent' : 'retrying');
    const announcement = setTimeout(() => {
      if (decision.attempt === 2) announce(t('v2.loader.announce.retrying'));
    }, 0);
    const retry = setTimeout(() => {
      void router.invalidate();
    }, decision.delayMs);
    return () => {
      clearTimeout(announcement);
      clearTimeout(retry);
    };
  }, [policy, router, announce]);

  const retryNow = () => {
    policy.reset();
    void router.invalidate();
  };

  const retry = { label: t('common.retry'), onClick: retryNow };
  if (phase === 'exhausted') return <NoticePage title={t('v2.loader.error.title')} text={t('v2.loader.error.body')} action={retry} />;
  return <WaitingPage announced={false} text={phase === 'silent' ? silentText : t('v2.loader.reconnecting')} action={phase === 'retrying' ? retry : undefined} />;
}
