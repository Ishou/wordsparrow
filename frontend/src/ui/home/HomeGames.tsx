import { Link } from '@tanstack/react-router';
import { CaretRight } from '@phosphor-icons/react';
import { css } from 'styled-system/css';
import { GameActions } from '@/ui/grids/GameActions';
import { GameRow, gameList } from '@/ui/grids/GameRow';
import { gameName, sortGames } from '@/ui/grids/gamesModel';
import { useGames, type GamesDeps } from '@/ui/grids/useGames';
import { t } from '@/ui/i18n';
import { sectionHead, sectionLink, sectionTitle } from './homeStyles';

const section = css({ minWidth: 0, display: 'flex', flexDirection: 'column' });
const card = css({ padding: '4px 18px', borderRadius: '22px', bg: 'ws.surface', boxShadow: 'wsCard', lg: { flex: 1, paddingInline: '20px' } });

const SHOWN = 2;

/** The latest games, those under way first. */
export function HomeGames(deps: GamesDeps) {
  const games = useGames(deps);
  const now = new Date();
  const { current, finished } = sortGames(games.list, now);
  const all = [...current, ...finished];
  if (all.length === 0) return games.dialogs;
  return (
    <section className={section} data-beside="">
      <div className={sectionHead}>
        <h2 className={sectionTitle}>{t('home.games.title')}</h2>
        {all.length > SHOWN ? <Link to="/grilles/multijoueur" className={sectionLink}>{t('home.list.seeAll', { count: all.length })}<CaretRight size={16} weight="bold" aria-hidden="true" /></Link> : null}
      </div>
      <div className={card}><ul className={gameList}>
        {all.slice(0, SHOWN).map((game) => (
          <GameRow key={game.id} game={game} now={now} onClaim={games.claim} actions={<GameActions game={game} name={gameName(game)} onLeave={games.leave} />} />
        ))}
      </ul></div>
      {games.dialogs}
    </section>
  );
}
