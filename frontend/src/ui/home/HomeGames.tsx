import { useEffect, useRef, useState } from 'react';
import { css, cx } from 'styled-system/css';
import { Skeleton } from '@/design-system';
import { GameActions } from '@/ui/grids/GameActions';
import { GameRow, gameList } from '@/ui/grids/GameRow';
import { gameName, sortGames } from '@/ui/grids/gamesModel';
import { useGames, type GamesDeps } from '@/ui/grids/useGames';
import { t } from '@/ui/i18n';
import { useLate } from '@/ui/lib/useLate';
import { textButton } from '@/ui/page/pageStyles';
import { sectionHead, sectionTitle } from './homeStyles';
import { SeeAllLink } from './SeeAllLink';

const section = css({ minWidth: 0, display: 'flex', flexDirection: 'column' });
const card = css({ padding: '4px 18px', borderRadius: '22px', bg: 'ws.surface', boxShadow: 'wsCard', lg: { flex: 1, display: 'flex', flexDirection: 'column', paddingInline: '20px' } });
// Beside the week, the games share the height of its card.
const shared = css({ lg: { flex: 1, display: 'grid', gridAutoRows: '1fr' } });
const row = css({ display: 'flex', alignItems: 'center', gap: '12px', lg: { flexGrow: 1 }, '&:not(:last-child)': { borderBottom: '1px solid token(colors.ws.line)' } });
const lines = css({ display: 'grid', gap: '8px' });
const unreachable = css({ display: 'flex', flexGrow: 1, flexDirection: 'column', alignItems: 'center', justifyContent: 'center', fontFamily: 'wsUi', fontSize: '15px', fontWeight: 'bold', lineHeight: '20px', textAlign: 'center', color: 'ws.textMuted' });

const SHOWN = 2;
const ROW_HEIGHT = 60;

/** The latest games, those under way first; the room they took last time is kept for them until they arrive. */
export function HomeGames(deps: GamesDeps) {
  const { homeMemory } = deps;
  const games = useGames(deps);
  const [kept] = useState(() => homeMemory?.load()?.games);
  const late = useLate(games.loading);
  const listRef = useRef<HTMLUListElement>(null);
  const now = new Date();
  const { current, finished } = sortGames(games.list, now);
  const all = [...current, ...finished];
  const missing = games.loading || games.failed;
  const seeAll = all.length > SHOWN;

  useEffect(() => {
    if (missing) return;
    const rows = [...(listRef.current?.children ?? [])].map((row) => (row as HTMLElement).offsetHeight);
    homeMemory?.remember({ games: { width: window.innerWidth, rows, seeAll } });
  }, [missing, games.list, seeAll, homeMemory]);

  if (missing ? !kept?.rows.length : all.length === 0) return games.dialogs;
  const rows = kept?.width === window.innerWidth ? kept.rows : (kept?.rows ?? []).map(() => ROW_HEIGHT);
  const waiting = games.loading && !late;
  return (
    <section className={section} data-beside="" aria-busy={waiting || undefined}>
      <div className={sectionHead}>
        <h2 className={sectionTitle}>{t('home.games.title')}</h2>
        {(missing ? kept?.seeAll : seeAll) ? <SeeAllLink to="/grilles/multijoueur" count={all.length} state={!missing ? 'known' : waiting ? 'waiting' : 'late'} /> : null}
      </div>
      <div className={card}>
        {!missing ? (
          <ul className={cx(gameList, shared)} ref={listRef}>
            {all.slice(0, SHOWN).map((game) => (
              <GameRow key={game.id} game={game} now={now} onClaim={games.claim} actions={<GameActions game={game} name={gameName(game)} onLeave={games.leave} />} />
            ))}
          </ul>
        ) : waiting ? (
          rows.map((height, i) => (
            <div key={i} className={row} style={{ height }}>
              <Skeleton circle width={34} height={34} tone="onCard" />
              <span className={lines}><Skeleton width={120} height={13} tone="onCard" /><Skeleton width={76} height={11} tone="onCard" /></span>
            </div>
          ))
        ) : (
          <div className={unreachable} style={{ height: Math.max(ROW_HEIGHT, rows.reduce((sum, height) => sum + height, 0)) }}>
            {t('home.games.unreachable')}
            <button type="button" className={textButton} onClick={games.retry}>{t('common.retry')}</button>
          </div>
        )}
      </div>
      {games.dialogs}
    </section>
  );
}
