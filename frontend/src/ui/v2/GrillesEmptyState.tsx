import { t } from '@/ui/i18n';
import { NoticeCard } from '@/ui/page/NoticePage';

/** The /grilles/en-cours page when nothing is started. */
export function GrillesEmptyState({ onPlay }: { readonly onPlay: () => void }) {
  return <NoticeCard level={2} title={t('v2.grilles.empty.progress.title')} text={t('v2.grilles.empty.progress.body')} action={{ label: t('v2.grilles.empty.cta'), onClick: onPlay }} />;
}
