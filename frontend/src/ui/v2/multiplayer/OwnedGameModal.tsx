import { Link } from '@tanstack/react-router';
import { CaretRight, LockSimple } from '@phosphor-icons/react';
import { css, cx } from 'styled-system/css';
import { wordsNotReady } from '@/design-system/notReady';
import { hostOf } from '@/ui/components/lobby/lobbyView';
import { seatOf, type Lobby, type LobbyId } from '@/domain/game';
import { gameDay } from '@/ui/grids/gamesModel';
import { focusable, sinks } from '@/ui/home/homeStyles';
import { t } from '@/ui/i18n';
import { useCanSubscribe } from '@/ui/components/billing';
import { button, errorText, primary } from '@/ui/page/pageStyles';
import { PlayerFace } from '@/ui/page/PlayerFace';
import { Sheet } from '@/ui/page/Sheet';

const faces = css({ display: 'flex', justifyContent: 'center', gap: '6px', flexWrap: 'wrap' });
const offer = css({ display: 'flex', alignItems: 'center', gap: '14px', padding: '12px 16px', borderRadius: 'wsCardSmall', bg: 'ws.markerSoft', color: 'ws.onMarkerSoft', textDecoration: 'none' });
const offerWords = css({ flex: 1, minWidth: 0, fontSize: '14px', fontWeight: 'bold', lineHeight: '19px', '& > strong': { display: 'block', fontSize: '16px', fontWeight: 'black', lineHeight: '22px' } });
const other = cx(css({ textWrap: 'balance', minHeight: '44px', padding: '4px 10px', border: 0, borderRadius: 'wsControlSmall', bg: 'transparent', color: 'ws.text', fontFamily: 'wsUi', fontSize: '16px', fontWeight: 'black', lineHeight: '22px', cursor: 'pointer', '& > small': { display: 'block', fontSize: '14px', fontWeight: 'bold', color: 'ws.textMuted' } }), wordsNotReady);

const failure = css({ margin: 0, textAlign: 'center' });

/** A new game asked for while one's own is still going on: informs, never blocks (ADR-0098 §6). */
export function OwnedGameModal({
  lobby,
  onRejoindre,
  onStartNew,
  onClose,
  startingNew = false,
  failed = false,
  finalFocusEl,
}: {
  // Non-null opens the modal; `null` keeps it closed.
  readonly lobby: (Lobby & { readonly id: LobbyId }) | null;
  readonly onRejoindre: () => void;
  readonly onStartNew: () => void;
  readonly onClose: () => void;
  readonly startingNew?: boolean;
  readonly failed?: boolean;
  /** Where the focus goes back to, when what opened the sheet is gone. */
  readonly finalFocusEl?: () => HTMLElement | null;
}) {
  const canSubscribe = useCanSubscribe();
  const players = lobby?.players ?? [];
  const me = lobby && hostOf(lobby);
  const friends = players.filter((p) => p !== me).map((p) => p.pseudonym);
  const day = lobby?.game ? gameDay(lobby.game.startedAt, new Date()) : null;
  const names = friends.length > 2 ? t('v2.multiplayer.owned.friends', { count: friends.length }) : friends.join(' et ');
  return (
    <Sheet
      open={lobby != null}
      onClose={() => { if (!startingNew) onClose(); }}
      title={t('v2.multiplayer.owned.title')}
      description={[friends.length > 0 ? t('v2.multiplayer.owned.with', { names }) : t('v2.multiplayer.owned.alone'), day ? t(/^\d/.test(day) ? 'v2.multiplayer.owned.sinceDate' : 'v2.multiplayer.owned.since', { day }) : null].filter(Boolean).join(', ')}
      backdropTestId="owned-game-modal-backdrop"
      finalFocusEl={finalFocusEl}
    >
      {friends.length > 0 ? <div className={faces}>{players.map((p) => <PlayerFace key={p.playerId} pseudonym={p.pseudonym} seat={seatOf(players, p)} size={players.length > 7 ? 34 : 40} />)}</div> : null}
      <button type="button" className={cx(button, primary)} onClick={onRejoindre} disabled={startingNew} aria-busy={startingNew || undefined}>{t('v2.multiplayer.owned.rejoin')}</button>
      {canSubscribe ? (
        <Link to="/abonnement" className={cx(offer, focusable, sinks)} onClick={onClose}>
          <LockSimple size={20} weight="bold" aria-hidden="true" />
          <span className={offerWords}><strong>{t('v2.multiplayer.owned.keepBoth')}</strong> {t('v2.multiplayer.owned.subscriberHint')}</span>
          <CaretRight size={17} weight="bold" aria-hidden="true" />
        </Link>
      ) : null}
      <button type="button" className={cx(other, focusable)} onClick={() => { if (!startingNew) onStartNew(); }} aria-disabled={startingNew || undefined} aria-busy={startingNew || undefined}>
        {startingNew ? t('v2.multiplayer.creating') : t('v2.multiplayer.owned.startNew')}
        {friends.length > 0 ? <> <small>{t('v2.multiplayer.owned.theyGoOn', { count: friends.length, names })}</small></> : null}
      </button>
      {failed ? <p className={cx(errorText, failure)} role="alert">{t('grids.games.createFailed')}</p> : null}
    </Sheet>
  );
}
