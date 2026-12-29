import { useNavigate, useRouter } from '@tanstack/react-router';
import { AuthoredPuzzleError } from '@/application';
import { t } from '@/ui/i18n';
import { NoticePage } from '@/ui/page/NoticePage';

/** A link that leads to no grid, or to one that did not load. */
export function GridError({ error, goneText = t('authored.gone.text') }: { readonly error: unknown; readonly goneText?: string }) {
  const navigate = useNavigate();
  const router = useRouter();
  return error instanceof AuthoredPuzzleError && error.kind === 'gone'
    ? <NoticePage title={t('authored.gone.title')} text={goneText} action={{ label: t('authored.gone.cta'), onClick: () => void navigate({ to: '/play', replace: true, state: { goesOn: true } }) }} />
    : <NoticePage title={t('route.play.loadError.title')} text={t('route.play.loadError.body')} action={{ label: t('common.retry'), onClick: () => void router.invalidate() }} />;
}
