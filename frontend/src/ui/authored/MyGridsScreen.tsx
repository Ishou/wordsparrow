import { useEffect, useState } from 'react';
import { Link, useNavigate } from '@tanstack/react-router';
import { CaretRight } from '@phosphor-icons/react';
import { css, cx } from 'styled-system/css';
import type { AuthoredMakings, AuthoredPuzzles } from '@/application';
import type { AuthClient } from '@/application/auth';
import type { AuthoredEntry } from '@/domain';
import { Skeleton } from '@/design-system';
import { focusable, raised } from '@/ui/home/homeStyles';
import { Thumb } from '@/ui/resume/Thumb';
import { t } from '@/ui/i18n';
import { relativeTimeFr } from '@/ui/lib/relativeTimeFr';
import { useWaited } from '@/ui/lib/useWaited';
import { NoticeCard } from '@/ui/page/NoticePage';
import { appears, button, primary } from '@/ui/page/pageStyles';
import { SkyPage } from '@/ui/page/SkyPage';
import { SignInSheet } from '@/ui/v2/SignInSheet';
import { useMaking } from './useMaking';
import { useMyGrids } from './useMyGrids';

const list = css({ listStyle: 'none', margin: '0 -3px 16px', padding: 0, display: 'flex', flexDirection: 'column', gap: '12px' });
const card = css({ display: 'flex', alignItems: 'center', gap: '14px', padding: '12px 14px', borderRadius: 'wsCardSmall', bg: 'ws.surface', color: 'ws.text', textDecoration: 'none', boxShadow: 'wsCard' });
const words = css({ flex: 1, minWidth: 0 });
const name = css({ fontSize: '16px', fontWeight: 'black', lineHeight: '21px', overflowWrap: 'anywhere', lineClamp: '2' });
const detail = css({ display: 'block', marginTop: '2px', fontSize: '14px', fontWeight: 'bold', lineHeight: '18px', color: 'ws.textMuted' });
const caret = css({ flex: 'none' });

const wordsOf = (entries: readonly AuthoredEntry[]) => entries.map(({ word }) => word).join(', ');

/** The grids a player made; each opens on its link, its words and the way to delete it. */
export function MyGridsScreen({ authoredPuzzles, authoredMakings, authClient }: { readonly authoredPuzzles?: AuthoredPuzzles; readonly authoredMakings?: AuthoredMakings; readonly authClient?: AuthClient }) {
  const navigate = useNavigate();
  const { words: beingMade, made, failure, rest, isAmong } = useMaking(authoredMakings);
  const { grids, status, before, retry } = useMyGrids(authoredPuzzles, beingMade !== null && !made);
  const shown = made !== undefined && !before;
  useEffect(() => { if (shown) rest(); }, [shown, rest]);
  // A grid made whose row was on the screen has been told: the page of the words must not lead to it again.
  const told = made !== undefined && status === 'ready';
  useEffect(() => (told ? rest : undefined), [told, rest]);
  const isThere = isAmong(grids);
  // Made, but not in the list yet: its row leads to it all the same.
  const rows = beingMade && made && !shown && !isThere ? [{ createdAt: new Date().toISOString(), ...made, entries: beingMade }, ...grids] : grids;
  const line = beingMade && !made && !isThere
    ? { title: wordsOf(beingMade), text: t('authored.making') }
    : failure ? { title: t('authored.making.failed'), text: t('authored.making.kept') } : undefined;
  const waited = useWaited(status === 'loading');
  const [signingIn, setSigningIn] = useState(false);
  const signIn = { title: t('authored.mine.signIn.title'), text: t('authored.mine.signIn.text') };
  return (
    <SkyPage title={t('authored.mine.title')} backTo="/creer">
      {status === 'loading' ? (
        <div className={list} role="status" aria-label={t('common.loading')}>{[0, 1, 2].map((i) => <Skeleton key={i} tone="onCard" height={77} radius="var(--radii-ws-card-small)" />)}</div>
      ) : status === 'failed' ? (
        <NoticeCard level={2} title={t('route.play.loadError.title')} text={t('authored.mine.error')} action={{ label: t('common.retry'), onClick: retry }} />
      ) : status === 'guest' ? (
        <NoticeCard level={2} {...signIn} action={{ label: t('player.signIn'), onClick: () => setSigningIn(true) }} />
      ) : rows.length === 0 && !line ? (
        <NoticeCard level={2} title={t('authored.mine.empty.title')} text={t('authored.mine.empty.text')} action={{ label: t('authored.title'), onClick: () => void navigate({ to: '/creer' }) }} />
      ) : (
        <>
          <ul className={cx(list, waited && appears)}>
            {line ? (
              <li>
                <div role="status" className={card}>
                  <Thumb pct={0} />
                  <span className={words}><span className={name}>{line.title}</span><span className={detail}>{line.text}</span></span>
                  {/* Keeps the room of the arrow: the words wrap as they will once the row can be opened. */}
                  <CaretRight className={caret} size={16} weight="bold" visibility="hidden" aria-hidden="true" />
                </div>
              </li>
            ) : null}
            {rows.map(({ id, name: given, entries, width, height, createdAt }) => (
              <li key={id}>
                <Link to="/mes-grilles/$puzzleId" params={{ puzzleId: id }} className={cx(card, focusable, raised)}>
                  <Thumb pct={100} />
                  <span className={words}>
                    <span className={name}>{given ?? wordsOf(entries)}</span>
                    <span className={detail}>{relativeTimeFr(createdAt)}, {width} × {height}</span>
                  </span>
                  <CaretRight className={caret} size={16} weight="bold" aria-hidden="true" />
                </Link>
              </li>
            ))}
          </ul>
          <Link to="/creer" className={cx(button, primary)}>{t('authored.title')}</Link>
        </>
      )}
      <SignInSheet open={signingIn} authClient={authClient} onClose={() => setSigningIn(false)} title={signIn.title} description={signIn.text} />
    </SkyPage>
  );
}
