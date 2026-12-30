import { useState } from 'react';
import { LobbyClientError } from '@/application/game';
import { t } from '@/ui/i18n';

/** Why the server refused, as far as the player can do something about it. */
export const claimRefusal = (error: unknown): string =>
  t(error instanceof LobbyClientError && error.problem?.type.endsWith('/active-game-quota-exceeded') ? 'route.lobby.error.claimWhileHosting' : 'route.lobby.error.cannotClaim');

/** Takes over a game its host has left for good (ADR-0098); it goes once the server has told everybody of the new one. */
export function ClaimButton({ className, onClaim }: { readonly className: string; readonly onClaim: () => Promise<void> }) {
  const [claiming, setClaiming] = useState(false);
  const claim = () => {
    if (claiming) return;
    setClaiming(true);
    void onClaim().finally(() => setClaiming(false));
  };
  // Not `disabled`, which would take the focus away from whoever pressed it.
  return (
    <button type="button" className={className} onClick={claim} aria-disabled={claiming || undefined} aria-busy={claiming || undefined}>
      {t(claiming ? 'v2.multiplayer.coop.claiming' : 'v2.multiplayer.coop.claim')}
    </button>
  );
}
