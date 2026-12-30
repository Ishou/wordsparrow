import { css, cx } from 'styled-system/css';
import { t } from '@/ui/i18n';
import { button, primary } from '@/ui/page/pageStyles';
import { plainCard } from '@/ui/player/SettingsRow';
import { ClaimButton } from './ClaimButton';

const card = cx(plainCard, css({ display: 'flex', flexDirection: 'column', gap: '12px', padding: '16px 18px 18px', textAlign: 'center' }));
const why = css({ margin: 0, fontFamily: 'wsDisplay', fontSize: '21px', fontWeight: 'semibold', lineHeight: '1.2' });

/** Why the game waits, and the way on, never one without the other. */
export function ClaimCard({ className, onClaim }: { readonly className?: string; readonly onClaim: () => Promise<void> }) {
  return (
    <section className={cx(card, className)}>
      <h2 className={why}>{t('v2.multiplayer.coop.ownerless')}</h2>
      <ClaimButton className={cx(button, primary)} onClaim={onClaim} />
    </section>
  );
}
