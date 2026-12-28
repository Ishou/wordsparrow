import { useLayoutEffect } from 'react';
import { useNavigate } from '@tanstack/react-router';
import { t } from '@/ui/i18n';
import { NoticePage } from '@/ui/page/NoticePage';

// No per-route head() slot on not-found paths, so set the title imperatively — axe's document-title rule (WCAG 2.4.2) otherwise fails on the stale title.
function useNotFoundDocumentTitle() {
  useLayoutEffect(() => {
    const previous = document.title;
    document.title = 'Page introuvable — WordSparrow';
    return () => {
      document.title = previous;
    };
  }, []);
}

export function NotFoundScreen() {
  const navigate = useNavigate();
  useNotFoundDocumentTitle();
  return <NoticePage title={t('route.notFound.title')} text={t('route.notFound.body')} action={{ label: t('route.notFound.cta'), onClick: () => void navigate({ to: '/' }) }} />;
}
