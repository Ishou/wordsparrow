import { Link } from '@tanstack/react-router';
import { CaretRight } from '@phosphor-icons/react';
import { css } from 'styled-system/css';
import { GameRow, gameList } from '@/ui/grids/GameRow';
import { sortGames } from '@/ui/grids/gamesModel';
import { useGames, type GamesDeps } from '@/ui/grids/useGames';
import { t } from '@/ui/i18n';
import { sectionHead, sectionLink, sectionTitle } from './homeStyles';

const section = css({ minWidth: 0, display: 'flex', flexDirection: 'column' });
const card = css({ padding: '4px 18px', borderRadius: '22px', bg: 'ws.surface', boxShadow: 'wsCard', lg: { flex: 1, paddingInline: '20px' } });

const SHOWN = 2;

/** The latest games under way; finished ones only count in the full list. */
export function HomeGames(deps: Omit<GamesDeps, 'refreshKey'>) {
  const games = useGames({ ...deps, refreshKey: 'home' });
  const { current, finished } = sortGames(games.list);
  if (current.length === 0) return games.dialogs;
  const total = current.length + finished.length;
  const now = new Date();
  return (
    <section className={section} data-beside="">
      <div className={sectionHead}>
        <h2 className={sectionTitle}>{t('home.games.title')}</h2>
        {total > SHOWN ? <Link to="/grilles/multijoueur" className={sectionLink}>{t('home.list.seeAll', { count: total })}<CaretRight size={16} weight="bold" aria-hidden="true" /></Link> : null}
      </div>
      <div className={card}><ul className={gameList}>{current.slice(0, SHOWN).map((game) => <GameRow key={game.id} game={game} now={now} onClaim={games.claim} />)}</ul></div>
      {games.dialogs}
    </section>
  );
}
