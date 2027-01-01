import { css, cx } from 'styled-system/css';
import type { Player } from '@/domain/game';
import { seatOf } from '@/domain/game';
import { playingWith } from '@/ui/grids/gamesModel';
import { t } from '@/ui/i18n';
import { ExampleGrid } from '@/ui/page/ExampleGrid';
import { button, primary } from '@/ui/page/pageStyles';
import { PlayerFace } from '@/ui/page/PlayerFace';
import { SkyPage } from '@/ui/page/SkyPage';
import { plainCard } from '@/ui/player/SettingsRow';

// Without a title in the bar, the card would lie over the bottom of the sun.
const underSky = css({ marginTop: '26px' });
const card = cx(plainCard, css({ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '12px', padding: '22px 20px', textAlign: 'center' }));
// Without it on a short screen, where the button would leave the page.
const picture = css({ '--picture-max': '220px', width: '100%', marginBottom: '8px', '@media (max-height: 619px)': { display: 'none' } });
const heading = css({ margin: 0, fontFamily: 'wsDisplay', fontSize: '25px', fontWeight: 'semibold', lineHeight: '1.15' });
const faces = css({ display: 'flex', flexWrap: 'wrap', justifyContent: 'center', gap: '8px', marginTop: '4px' });
const who = css({ margin: 0, fontSize: '18px', fontWeight: 'black', lineHeight: '24px', overflowWrap: 'anywhere', textWrap: 'balance' });
const words = css({ margin: 0, fontSize: '16px', lineHeight: '24px', textWrap: 'balance' });
const act = css({ marginTop: '8px' });

/** What the link of a game opens: a seat is taken only by who asks for it. */
export function InvitationScreen({ players, inRace, onJoin }: { readonly players: ReadonlyArray<Player>; readonly inRace: boolean; readonly onJoin: () => void }) {
  return (
    <SkyPage ends="garden">
      <div className={underSky}>
        <div className={card}>
          <div className={picture}><ExampleGrid shows="seats" players={inRace ? 1 : Math.max(1, players.length)} /></div>
          <h1 className={heading}>{t('route.join.invited.title')}</h1>
          {players.length > 0 ? (
            <>
              <div className={faces} aria-hidden="true">{players.map((player) => <PlayerFace key={player.playerId} pseudonym={player.pseudonym} seat={seatOf(players, player)} size={44} />)}</div>
              <p className={who}>{playingWith(players.map(({ pseudonym }) => pseudonym))}</p>
            </>
          ) : null}
          <p className={words}>{t(inRace ? 'route.join.invited.race' : 'route.join.invited.together')}</p>
          <button type="button" className={cx(button, primary, act)} onClick={onJoin}>{t('join.submit')}</button>
        </div>
      </div>
    </SkyPage>
  );
}
