import { useEffect, useRef, useState } from 'react';
import { css, cx } from 'styled-system/css';
import type { LobbySummary } from '@/application/game';
import { keptGames } from '@/application/session/HomeMemory';
import { Skeleton } from '@/design-system';
import { GameActions } from '@/ui/grids/GameActions';
import { GameRow, gameList } from '@/ui/grids/GameRow';
import { gameName, goesAt, sortGames } from '@/ui/grids/gamesModel';
import { RetryButton } from '@/ui/grids/RetryButton';
import { useGames, type GamesDeps } from '@/ui/grids/useGames';
import { t } from '@/ui/i18n';
import { useWaited } from '@/ui/lib/useWaited';
import { appears } from '@/ui/page/pageStyles';
import { sectionHead, sectionTitle } from './homeStyles';
import { SeeAllLink } from './SeeAllLink';

const section = css({ minWidth: 0, display: 'flex', flexDirection: 'column' });
// Beside the week, whatever their number: one game stands in the middle of a card as tall.
const beside = css({ lg: { gridColumn: 'span 2' } });
// Under all the rest but the small links of the foot.
const below = css({ order: 1 });
const card = css({ flex: 1, display: 'grid', alignContent: 'center', padding: '4px 18px', borderRadius: '22px', bg: 'ws.surface', boxShadow: 'wsCard', lg: { paddingInline: '20px' } });
const row = css({ display: 'flex', alignItems: 'center', gap: '12px', '&:not(:last-child)': { borderBottom: '1px solid token(colors.ws.line)' } });
const lines = css({ display: 'grid', gap: '8px' });
const unreachable = css({ display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', fontFamily: 'wsUi', fontSize: '15px', fontWeight: 'bold', lineHeight: '20px', textAlign: 'center', color: 'ws.textMuted' });

const srOnly = css({ srOnly: true });
// It takes the focus only from the button that goes away.
const title = css({ outline: 'none' });

const SHOWN = 2;
const ROW_HEIGHT = 60;

function inOrder(list: ReadonlyArray<LobbySummary>, now: Date): ReadonlyArray<LobbySummary> {
  const { current, finished } = sortGames(list, now);
  return [...current, ...finished];
}

export interface HomeGamesProps extends GamesDeps {
  /** No place was kept for them higher up. */
  readonly unexpected?: boolean;
}

/** The latest games, those under way first; the room they took last time is kept for them until they arrive, and they take no more of it for this visit. */
export function HomeGames({ unexpected = false, ...deps }: HomeGamesProps) {
  const { homeMemory } = deps;
  const games = useGames(deps);
  const [kept] = useState(() => keptGames(homeMemory, Date.now()));
  const [room] = useState(() => (unexpected ? SHOWN : Math.min(SHOWN, games.loading ? kept?.rows.length ?? SHOWN : games.list.length)));
  const waited = useWaited(games.loading);
  const titleRef = useRef<HTMLHeadingElement>(null);
  const listRef = useRef<HTMLUListElement>(null);
  const now = new Date();
  const all = inOrder(games.list, now);
  const missing = games.loading || games.failed;
  const shown = all.slice(0, Math.max(1, room));
  const seeAll = all.length > shown.length;

  useEffect(() => {
    if (missing) return;
    const rows = [...(listRef.current?.children ?? [])].map((row) => (row as HTMLElement).offsetHeight);
    const all = inOrder(games.list, new Date());
    const next = all.slice(0, SHOWN);
    homeMemory?.remember({ games: { width: window.innerWidth, rows: next.map((_, i) => rows[i] ?? ROW_HEIGHT), seeAll: all.length > SHOWN, until: next.map(goesAt) } });
  }, [missing, games.list, homeMemory]);

  if (missing ? !kept?.rows.length : all.length === 0) return games.dialogs;
  const rows = kept?.width === window.innerWidth ? kept.rows : (kept?.rows ?? []).map(() => ROW_HEIGHT);
  return (
    <section className={cx(section, unexpected ? below : beside)} data-beside={unexpected ? undefined : ''}>
      <div className={sectionHead}>
        <h2 ref={titleRef} tabIndex={-1} className={cx(sectionTitle, title)}>{t('home.games.title')}</h2>
        {(missing ? kept?.seeAll : seeAll) ? <SeeAllLink to="/grilles/multijoueur" count={all.length} state={!missing ? 'known' : games.loading ? 'waiting' : 'late'} /> : null}
      </div>
      <div className={card}>
        {!missing ? (
          <ul className={cx(gameList, waited && appears)} ref={listRef}>
            {shown.map((game) => (
              <GameRow key={game.id} game={game} now={now} onClaim={games.claim} actions={<GameActions game={game} name={gameName(game)} onLeave={games.leave} />} />
            ))}
          </ul>
        ) : (
          <div className={games.failed ? unreachable : undefined} style={{ height: games.failed ? Math.max(ROW_HEIGHT, rows.reduce((sum, height) => sum + height, 0)) : undefined }}>
            <p role="status" className={games.failed ? undefined : srOnly}>{t(games.failed ? 'home.games.unreachable' : 'v2.grilles.plusieurs.loading')}</p>
            {games.failed ? <RetryButton onRetry={games.retry} heading={titleRef} /> : (
              <div aria-busy="true">
                {rows.map((height, i) => (
                  <div key={i} className={row} style={{ height }}>
                    <Skeleton circle width={34} height={34} tone="onCard" />
                    <span className={lines}><Skeleton width={120} height={13} tone="onCard" /><Skeleton width={76} height={11} tone="onCard" /></span>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </div>
      {games.dialogs}
    </section>
  );
}
