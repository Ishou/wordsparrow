import type { AuthoredDrafts, AuthoredPuzzles } from '@/application';
import type { AuthClient } from '@/application/auth';
import { isGuestAsFarAsKnown, useOptionalAuth } from '@/ui/components/auth';
import { t } from '@/ui/i18n';
import { GridPicture } from '@/ui/page/GridPicture';
import { OfferPage } from '@/ui/subscription/OfferPage';
import { EXAMPLE } from './example';
import { MyGridsRow } from './MyGridsRow';
import { usePlayerId } from './usePlayerId';

export interface OfferScreenProps {
  readonly authoredPuzzles?: AuthoredPuzzles;
  readonly authoredDrafts?: AuthoredDrafts;
  readonly authClient?: AuthClient;
}

/** What a player without the subscription sees: a grid already made, and the usual way to the offer. */
export function OfferScreen({ authoredPuzzles, authoredDrafts, authClient }: OfferScreenProps) {
  const player = usePlayerId();
  const guest = isGuestAsFarAsKnown(useOptionalAuth()?.state);
  const kept = (player !== undefined && authoredDrafts?.load(player)?.entries.length) || 0;
  return (
    <OfferPage
      title={t('authored.title')}
      text={kept > 0 ? t('authored.offer.kept', { count: kept }) : t('authored.offer.text')}
      picture={<GridPicture {...EXAMPLE} />}
      signIn={{ title: t('authored.title'), description: t('authored.offer.text') }}
      authClient={authClient}
    >
      {guest ? null : <MyGridsRow authoredPuzzles={authoredPuzzles} />}
    </OfferPage>
  );
}
