import { useState } from 'react';
import { useRouteContext } from '@tanstack/react-router';
import { css, cx } from 'styled-system/css';
import { Skeleton } from '@/design-system';
import { t } from '@/ui/i18n';
import { appears, button, primary } from '@/ui/page/pageStyles';
import { SignInSheet } from '@/ui/v2/SignInSheet';
import { PlayerPortrait } from './PlayerPortrait';
import { plainCard } from './SettingsRow';

const line = css({ display: 'flex', alignItems: 'center', gap: '16px', color: 'inherit', fontFamily: 'wsUi' });
// 5 px past the words under it, which start about 2 px in; on a phone the page title stands beside the back button, not above.
const portrait = css({ marginLeft: '-3px' });
const nobody = css({ bg: 'ws.surfaceSoft' });
const name = css({ margin: 0, fontFamily: 'wsDisplay', fontSize: '26px', fontWeight: 'semibold', lineHeight: '1.2', overflowWrap: 'anywhere' });
const detail = css({ margin: 0, fontSize: '14px', fontWeight: 'bold', lineHeight: '19px', color: 'ws.textMuted' });
// Its words lie on the sky, not on a card.
const onSky = css({ '&, & p': { color: 'ws.skyText' } });
const waiting = css({ marginBlock: '4px' });
const guestCard = css({ padding: '18px' });
const guestTitle = css({ '&&': { fontSize: '21px' } });
const signIn = css({ marginTop: '16px' });

export interface PlayerNameProps {
  readonly displayName: string;
  /** Absent while the server has not answered yet. */
  readonly subscriber?: boolean;
  /** Its placeholder was on screen first. */
  readonly waited?: boolean;
  /** 1 where the player's name is the title of the page. */
  readonly level: 1 | 2;
}

export function PlayerName({ displayName, subscriber, waited, level }: PlayerNameProps) {
  const Heading = `h${level}` as const;
  return (
    <div className={cx(line, onSky)}>
      <PlayerPortrait name={displayName} size="card" className={portrait} />
      <div>
        <Heading className={name}>{displayName}</Heading>
        {subscriber === undefined ? <Skeleton tone="onCard" width={112} height={11} radius={6} className={waiting} /> : <p className={cx(detail, waited && appears)}>{subscriber ? t('player.subscriber') : t('player.free')}</p>}
      </div>
    </div>
  );
}

export function GuestCard({ level }: { readonly level: 1 | 2 }) {
  const Heading = `h${level}` as const;
  const { authClient } = useRouteContext({ from: '__root__' });
  const [open, setOpen] = useState(false);
  return (
    <section className={cx(plainCard, guestCard)}>
      <div className={line}>
        <PlayerPortrait size="card" className={cx(portrait, nobody)} />
        <div>
          <Heading className={cx(name, guestTitle)}>{t('v2.signin.account.title')}</Heading>
          <p className={detail}>{t('player.guest')}</p>
        </div>
      </div>
      <button type="button" className={cx(button, primary, signIn)} onClick={() => setOpen(true)}>{t('player.signIn')}</button>
      <SignInSheet open={open} authClient={authClient} onClose={() => setOpen(false)} title={t('v2.signin.account.title')} description={t('v2.signin.account.description')} />
    </section>
  );
}
