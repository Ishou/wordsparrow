import { useState } from 'react';
import { useRouteContext } from '@tanstack/react-router';
import { css, cx } from 'styled-system/css';
import { Skeleton } from '@/design-system';
import { t } from '@/ui/i18n';
import { button, primary } from '@/ui/page/pageStyles';
import { SignInSheet } from '@/ui/v2/SignInSheet';
import { plainCard } from './SettingsRow';

const line = css({ display: 'flex', alignItems: 'center', gap: '16px', color: 'ws.text', fontFamily: 'wsUi' });
const portrait = css({ display: 'flex', alignItems: 'center', justifyContent: 'center', width: '68px', height: '68px', flex: 'none', borderRadius: '50%', bg: '#F9DCE5' });
const name = css({ margin: 0, fontFamily: 'wsDisplay', fontSize: '26px', fontWeight: 'semibold', lineHeight: '1.2', overflowWrap: 'anywhere' });
const detail = css({ margin: 0, fontSize: '14px', fontWeight: 'bold', lineHeight: '19px', color: 'ws.textMuted' });
const waiting = css({ marginBlock: '4px' });
const guestCard = css({ padding: '18px' });
const guestTitle = css({ '&&': { fontSize: '21px' } });
const signIn = css({ marginTop: '16px' });

function Portrait() {
  return (
    <span className={portrait}>
      <svg width="50" height="40" viewBox="-30 -20 60 40" aria-hidden="true">
        <path d="M-23 -2 L-8 1 L-12 12 Z" fill="#214B40" />
        <path d="M-10 12 C-16 9 -16 -2 -11 -8 C-6 -14 3 -15 10 -11 C14 -9 17 -5 17 -1 L25 -3 L17 2 C17 9 11 15 3 15 C-2 15 -7 14 -10 12 Z" fill="#D45D83" />
        <path d="M-4 -2 C3 -3 9 1 10 8 C3 9 -3 6 -4 -2 Z" fill="#BE4970" />
        <path d="M-8 10 C-5 13 0 13 4 12 C1 15 -5 15 -8 10 Z" fill="#F6C9D7" />
        <path d="M17 -2 L26 -.5 L17 1.5 Z" fill="#D8C77A" />
        <circle cx="12.5" cy="-2.5" r="2.4" fill="#fff" />
        <circle cx="13" cy="-2.3" r="1.3" fill="#214B40" />
      </svg>
    </span>
  );
}

export interface PlayerNameProps {
  readonly displayName: string;
  /** Absent while the server has not answered yet. */
  readonly subscriber?: boolean;
  /** 1 where the player's name is the title of the page. */
  readonly level: 1 | 2;
}

export function PlayerName({ displayName, subscriber, level }: PlayerNameProps) {
  const Heading = `h${level}` as const;
  return (
    <div className={line}>
      <Portrait />
      <div>
        <Heading className={name}>{displayName}</Heading>
        {subscriber === undefined ? <Skeleton tone="onCard" width={112} height={11} radius={6} className={waiting} /> : <p className={detail}>{subscriber ? t('player.subscriber') : t('player.free')}</p>}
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
        <Portrait />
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
