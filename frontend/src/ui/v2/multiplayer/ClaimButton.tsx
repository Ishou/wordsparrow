import { useState } from 'react';
import { t } from '@/ui/i18n';

/** Takes over a game its host has left for good (ADR-0098); it goes once the server has told everybody of the new one. */
export function ClaimButton({ className, onClaim }: { readonly className: string; readonly onClaim: () => Promise<void> }) {
  const [claiming, setClaiming] = useState(false);
  const claim = () => {
    setClaiming(true);
    void onClaim().finally(() => setClaiming(false));
  };
  return (
    <button type="button" className={className} onClick={claim} disabled={claiming} aria-busy={claiming || undefined}>
      {t(claiming ? 'v2.multiplayer.coop.claiming' : 'v2.multiplayer.coop.claim')}
    </button>
  );
}
