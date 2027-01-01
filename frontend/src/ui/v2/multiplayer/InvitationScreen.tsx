import { useState, type FormEvent } from 'react';
import { css, cx } from 'styled-system/css';
import { MAX_PSEUDONYM_LENGTH, seatOf, type Player } from '@/domain/game';
import { playingWith } from '@/ui/grids/gamesModel';
import { t } from '@/ui/i18n';
import { ExampleGrid } from '@/ui/page/ExampleGrid';
import { button, field, fieldLabel, primary } from '@/ui/page/pageStyles';
import { PlainField } from '@/ui/page/PlainField';
import { PlayerFace } from '@/ui/page/PlayerFace';
import { SkyPage } from '@/ui/page/SkyPage';
import { plainCard } from '@/ui/player/SettingsRow';

// Without a title in the bar, the card would lie over the bottom of the sun.
const underSky = css({ marginTop: '26px' });
const card = cx(plainCard, css({ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '12px', padding: '22px 20px', textAlign: 'center' }));
// Without it on a short screen, where the button would leave the page.
const picture = css({ '--picture-max': 'clamp(130px, calc(100dvh - 590px), 220px)', width: '100%', marginBottom: '8px', '@media (max-height: 709px)': { display: 'none' } });
const heading = css({ margin: 0, fontFamily: 'wsDisplay', fontSize: '25px', fontWeight: 'semibold', lineHeight: '1.15' });
const faces = css({ display: 'flex', flexWrap: 'wrap', justifyContent: 'center', gap: '8px', marginTop: '4px' });
const who = css({ margin: 0, fontSize: '18px', fontWeight: 'black', lineHeight: '24px', overflowWrap: 'anywhere', textWrap: 'balance' });
const words = css({ margin: 0, fontSize: '16px', lineHeight: '24px', textWrap: 'balance' });
const ask = css({ width: '100%', marginTop: '4px', textAlign: 'left' });
const act = css({ marginTop: '18px' });

/** What the link of a game opens: a seat is taken only by who asks for it. */
export function InvitationScreen({ players, inRace, guestName, onJoin }: {
  readonly players: ReadonlyArray<Player>;
  readonly inRace: boolean;
  /** The name kept on this device; absent for an account, which has its own. */
  readonly guestName?: string;
  /** With the name to play under, where the player gave another one. */
  readonly onJoin: (name?: string) => void;
}) {
  const [name, setName] = useState(guestName ?? '');
  const join = (event: FormEvent) => {
    event.preventDefault();
    const given = name.trim();
    onJoin(given === '' || given === guestName ? undefined : given);
  };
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
          <form className={ask} onSubmit={join} autoComplete="off">
            {guestName === undefined ? null : (
              <>
                <label className={fieldLabel} htmlFor="invited-name">{t('v2.erase.label')}</label>
                <PlainField id="invited-name" className={field} value={name} maxLength={MAX_PSEUDONYM_LENGTH} onFocus={(event) => event.target.select()} onChange={(event) => setName(event.target.value)} />
              </>
            )}
            <button type="submit" className={cx(button, primary, act)}>{t('join.submit')}</button>
          </form>
        </div>
      </div>
    </SkyPage>
  );
}
