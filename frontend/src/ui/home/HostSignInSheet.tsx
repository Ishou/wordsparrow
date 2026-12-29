import { t } from '@/ui/i18n';
import { SignInSheet } from '@/ui/v2/SignInSheet';
import type { AuthClient } from '@/application/auth';

export function HostSignInSheet({
  open,
  authClient,
  onClose,
  finalFocusEl,
}: {
  readonly open: boolean;
  readonly authClient?: AuthClient;
  readonly onClose: () => void;
  /** Where the focus goes back to, when what opened the sheet is gone. */
  readonly finalFocusEl?: () => HTMLElement | null;
}) {
  return (
    <SignInSheet
      open={open}
      authClient={authClient}
      onClose={onClose}
      finalFocusEl={finalFocusEl}
      title={t('home.host.signInPrompt')}
      description={t('home.host.subtitle')}
      backdropTestId="host-signin-sheet-backdrop"
    />
  );
}
