import { Link } from '@tanstack/react-router';
import { CaretRight, UsersThree } from '@phosphor-icons/react';
import { css, cx } from 'styled-system/css';
import { Skeleton } from '@/design-system';
import { focusable } from '@/ui/home/homeStyles';
import { t } from '@/ui/i18n';
import { GameRow, gameList } from './GameRow';
import { sortGames } from './gamesModel';
import { NewGameButtons, NewGamePill } from './NewGameButtons';
import type { Games } from './useGames';

const card = css({ padding: '14px 18px 6px', borderRadius: '22px', bg: 'ws.surface', boxShadow: 'wsCard' });
const head = css({ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '10px', minHeight: '44px', marginBottom: '2px' });
const title = css({ margin: 0, fontSize: '16px', fontWeight: 'black' });
const titleLink = css({ display: 'inline-flex', alignItems: 'center', gap: '10px', minHeight: '44px', borderRadius: '10px', color: 'ws.text', textDecoration: 'none' });
const tile = css({ display: 'flex', alignItems: 'center', justifyContent: 'center', width: '30px', height: '30px', flex: 'none', borderRadius: '10px', bg: 'ws.modeMulti', color: 'white' });
const text = css({ margin: '4px 0 16px', fontSize: '15px', fontWeight: 'bold', lineHeight: '21px', color: 'ws.textMuted' });
const empty = css({ paddingBottom: '12px' });
const waiting = css({ display: 'grid', gap: '20px', padding: '10px 0 14px' });
const others = css({ display: 'flex', alignItems: 'center', justifyContent: 'space-between', minHeight: '52px', borderTop: '1px solid token(colors.ws.line)', color: 'ws.text', fontSize: '15px', fontWeight: 'black', textDecoration: 'none' });

const SHOWN = 3;

/** The latest multiplayer games, or the way into a first one. */
export function GamesCard({ games }: { readonly games: Games }) {
  const { current, finished } = sortGames(games.list);
  const all = [...current, ...finished];
  const more = all.length - SHOWN;
  const now = new Date();
  const name = <><span className={tile}><UsersThree size={17} weight="fill" aria-hidden="true" /></span>{t('home.modes.multi')}</>;
  if (all.length === 0) {
    return (
      <section className={card} aria-busy={games.loading || undefined}>
        <h2 className={title}><span className={titleLink}>{name}</span></h2>
        {games.loading ? <div className={waiting}><Skeleton tone="onCard" height={40} radius={12} /><Skeleton tone="onCard" height={40} radius={12} /></div> : (
          <>
            <p className={text}>{t('grids.games.intro')}</p>
            <div className={empty}><NewGameButtons onCard {...games.newGame} /></div>
          </>
        )}
      </section>
    );
  }
  return (
    <section className={card}>
      <div className={head}>
        <h2 className={title}><Link to="/grilles/multijoueur" className={cx(titleLink, focusable)}>{name}<CaretRight size={14} weight="bold" aria-hidden="true" /></Link></h2>
        <NewGamePill {...games.newGame} />
      </div>
      <ul className={gameList}>{all.slice(0, SHOWN).map((game) => <GameRow key={game.id} game={game} now={now} onClaim={games.claim} />)}</ul>
      {more > 0 ? (
        <Link to="/grilles/multijoueur" className={cx(others, focusable)}>{more === 1 ? t('grids.games.oneMore') : t('grids.games.more', { count: more })}<CaretRight size={16} weight="bold" aria-hidden="true" /></Link>
      ) : null}
    </section>
  );
}
