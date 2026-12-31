import { useEffect, useRef, useState } from 'react';
import { ArrowsClockwise, Copy, Eye, EyeSlash, PencilSimple, ShareNetwork, UserPlus } from '@phosphor-icons/react';
import { css, cx } from 'styled-system/css';
import { notReady, wordsNotReady } from '@/design-system/notReady';
import type { ConnectionState } from '@/application/game';
import { hostOf } from '@/ui/components/lobby/lobbyView';
import { MAX_PLAYERS, MAX_PSEUDONYM_LENGTH, seatOf, type Lobby, type LobbyMode, type Player, type PlayerId, type Pseudonym } from '@/domain/game';
import { focusable, sinks } from '@/ui/home/homeStyles';
import { t } from '@/ui/i18n';
import { useCanNativeShare, type ShareInviteResult } from '@/ui/lib/shareInvite';
import { button, errorText, field, pastWords, primary } from '@/ui/page/pageStyles';
import { PlainField } from '@/ui/page/PlainField';
import { PlayerFace } from '@/ui/page/PlayerFace';
import { RemoveButton, RemovePlayerSheet } from './RemovePlayer';
import { PlayerRow, playerDetail, playerName, playerRow, playersList, rowButton } from './PlayerRow';
import { SkyPage } from '@/ui/page/SkyPage';
import { cardTitle, plainCard } from '@/ui/player/SettingsRow';
import { GridSizePicker } from '@/ui/v2/GridSizePicker';
import { ClaimCard } from './ClaimCard';
import { hostStarts } from './hostStarts';
import { ModeDrawing, ModePicker } from './ModePicker';
import { useTitleAfterClaim } from './useTitleAfterClaim';

export interface SalonScreenProps {
  readonly lobby: Lobby;
  // ADR-0066 (e): account-scoped local identity — roster "you" / avatar / self-connection key on this.
  readonly currentPlayerId: PlayerId;
  readonly isHost: boolean;
  readonly connectionState: ConnectionState;
  readonly pseudonymError: string | null;
  readonly isStarting: boolean;
  /** Without it, the start button says who is missing. */
  readonly canStart: boolean;
  readonly isRotating: boolean;
  readonly onRename: (pseudonym: Pseudonym) => void;
  readonly onSetGridConfig: (width: number, height: number) => void;
  /** The choice of the game shows only when the server gives a mode and the page can change it. */
  readonly onSetMode?: (mode: LobbyMode) => void;
  readonly onRemovePlayer: (playerId: PlayerId) => void;
  readonly onStart: () => void;
  readonly onRotateCode: () => void;
  // See ShareInviteResult (shareInvite.ts) for the gating rule.
  readonly onCopyShareUrl: () => Promise<ShareInviteResult | null>;
  /** Given while the game has no host and this player may become it. */
  readonly onClaim?: () => Promise<void>;
  readonly onLeave: () => void;
  readonly onClearPseudonymError?: () => void;
}

const COPY_FEEDBACK_MS = 2000;
const HIDDEN_CODE = '•'.repeat(6);

const page = css({ display: 'flex', flexDirection: 'column', gap: '20px' });
const card = cx(plainCard, css({ padding: '18px' }));
const cardHead = css({ '--under': '0px', display: 'flex', alignItems: 'center', justifyContent: 'space-between', minHeight: '44px', margin: '-8px 0 0', '& > h2': { margin: 0, fontSize: '15px', fontWeight: 'black' } });
const headAction = cx(css({ display: 'inline-flex', alignItems: 'center', gap: '7px', minHeight: '44px', padding: 0, border: 0, borderRadius: 'wsControlSmall', bg: 'transparent', color: 'ws.text', fontFamily: 'wsUi', fontSize: '15px', fontWeight: 'black', cursor: 'pointer' }), wordsNotReady);
const codeRow = css({ '--under': '0px', display: 'flex', alignItems: 'center', gap: '10px', margin: '0 -4px 14px' });
// Lying in the card: the space after the last letter is taken back, so that the six stand in the middle.
const code = css({ flex: 1, minWidth: 0, margin: 0, padding: '5px 4px', borderRadius: 'wsControlSmall', bg: 'ws.surfaceSoft', fontFamily: 'wsDisplay', fontSize: '30px', fontWeight: 'semibold', lineHeight: '44px', letterSpacing: '0.12em', textIndent: '0.12em', textAlign: 'center', overflowWrap: 'anywhere', '@media (max-width: 359px)': { fontSize: '25px', letterSpacing: '0.06em', textIndent: '0.06em' } });
const eye = css({ display: 'flex', alignItems: 'center', justifyContent: 'center', width: '54px', height: '54px', flex: 'none', padding: 0, border: 0, borderRadius: 'wsControlSmall', bg: 'ws.button', color: 'ws.text', cursor: 'pointer', boxShadow: 'wsOnCard' });
const share = cx(css({ bg: 'ws.modeMulti', color: 'white', boxShadow: 'inset calc(var(--paper-side) * 1px) 1px 0 color-mix(in srgb, token(colors.ws.modeMulti) 60%, white), calc(var(--paper-side) * 3px) 4px 0 token(colors.ws.shade)' }), notReady);
const copied = css({ margin: '10px 0 0', fontSize: '15px', fontWeight: 'bold', textAlign: 'center', _empty: { display: 'none' } });
const waiting = css({ display: 'flex', alignItems: 'center', gap: '16px' });
const grow = css({ flex: 1, minWidth: 0 });
const waitingDrawing = css({ marginTop: '12px' });
const waitingTitle = css({ margin: 0, fontFamily: 'wsDisplay', fontSize: '21px', fontWeight: 'semibold', lineHeight: '1.2', overflowWrap: 'anywhere' });
const freeSeat = css({ display: 'flex', alignItems: 'center', justifyContent: 'center', width: '40px', height: '40px', flex: 'none', borderRadius: '28%', border: '2px dashed token(colors.ws.controlLine)', color: 'ws.textMuted' });
const focusTarget = css({ outline: 'none' });
const leave = css({ alignSelf: 'center', minHeight: '44px', padding: '0 10px', border: 0, borderRadius: 'wsControlSmall', bg: 'transparent', color: 'inherit', fontFamily: 'wsUi', fontSize: '16px', fontWeight: 'black', textDecoration: 'underline', textUnderlineOffset: '4px', cursor: 'pointer' });
const inTurns = css({ display: 'grid', '& > *': { gridArea: '1 / 1' } });
const unsaid = css({ visibility: 'hidden' });
const srOnly = css({ srOnly: true });

const SELF_STATE: Record<ConnectionState, () => string> = {
  connected: () => t('v2.multiplayer.salon.you'),
  connecting: () => t('v2.multiplayer.salon.youConnecting'),
  reconnecting: () => t('v2.multiplayer.salon.youConnecting'),
  disconnected: () => t('v2.multiplayer.salon.youOffline'),
};

/** Where the players of a game gather before the host starts it. */
export function SalonScreen({
  lobby,
  currentPlayerId,
  isHost,
  connectionState,
  pseudonymError,
  isStarting,
  canStart,
  isRotating,
  onRename,
  onSetGridConfig,
  onSetMode,
  onRemovePlayer,
  onStart,
  onRotateCode,
  onCopyShareUrl,
  onClaim,
  onLeave,
  onClearPseudonymError,
}: SalonScreenProps) {
  const title = useTitleAfterClaim(onClaim !== undefined);
  const inRace = lobby.mode === 'RACE';
  const host = hostOf(lobby);
  const hostAway = host?.absent === true;
  const free = MAX_PLAYERS - lobby.players.length;
  const me = lobby.players.find((p) => p.playerId === currentPlayerId);
  // The icon and the label always say what the click does.
  const canShare = useCanNativeShare();

  const [justCopied, setJustCopied] = useState(false);
  const [codeRevealed, setCodeRevealed] = useState(false);
  const copyTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => () => { if (copyTimerRef.current !== null) clearTimeout(copyTimerRef.current); }, []);
  const handleCopy = () => {
    void (async () => {
      const result = await onCopyShareUrl();
      if (result !== 'copied') return;
      if (copyTimerRef.current !== null) clearTimeout(copyTimerRef.current);
      setJustCopied(true);
      copyTimerRef.current = setTimeout(() => { setJustCopied(false); copyTimerRef.current = null; }, COPY_FEEDBACK_MS);
    })();
  };

  const [removing, setRemoving] = useState<Player | null>(null);
  if (removing && !isHost) setRemoving(null);
  // The button that asked goes with its player.
  const askedFrom = useRef<HTMLButtonElement>(null);
  const playersTitle = useRef<HTMLHeadingElement>(null);
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState<string>(me?.pseudonym ?? '');
  const commitRename = () => {
    const trimmed = draft.trim();
    if (me && trimmed.length > 0 && trimmed !== me.pseudonym && trimmed.length <= MAX_PSEUDONYM_LENGTH) {
      onRename(trimmed as Pseudonym);
    }
    setEditing(false);
  };

  // The code comes with the connection. A short wait keeps the look of the card.
  const awaited = lobby.code == null;
  const invitation = (
    <section className={cx(card, pastWords)} aria-label={t('lobby.waitingRoom.codeLabel')}>
      <div className={cardHead}>
        <h2>{t('lobby.waitingRoom.codeLabel')}</h2>
        {isHost ? (
          <button type="button" className={cx(headAction, focusable)} onClick={onRotateCode} disabled={isRotating || awaited} aria-busy={isRotating || awaited || undefined}>
            <ArrowsClockwise size={17} weight="bold" aria-hidden="true" />
            {isRotating ? t('v2.multiplayer.salon.rotating') : t('v2.multiplayer.salon.rotate')}
          </button>
        ) : null}
      </div>
      <div className={codeRow}>
        <p className={code}>{(codeRevealed && lobby.code) || HIDDEN_CODE}</p>
        <button type="button" className={cx(eye, focusable, sinks)} onClick={() => setCodeRevealed((v) => !v)} disabled={awaited} aria-busy={awaited || undefined} aria-label={codeRevealed ? t('lobby.aria.hideCode') : t('lobby.aria.showCode')}>
          {codeRevealed ? <EyeSlash size={21} weight="bold" aria-hidden="true" /> : <Eye size={21} weight="bold" aria-hidden="true" />}
        </button>
      </div>
      <button type="button" className={cx(button, share)} onClick={handleCopy} disabled={awaited} aria-busy={awaited || undefined}>
        {canShare ? <ShareNetwork size={20} weight="bold" aria-hidden="true" /> : <Copy size={20} weight="bold" aria-hidden="true" />}
        {canShare ? t('lobby.waitingRoom.share') : t('lobby.waitingRoom.copy')}
      </button>
      <p role="status" className={copied}>{justCopied ? t('lobby.waitingRoom.copied') : ''}</p>
    </section>
  );

  const rename = editing ? (
    <PlainField
      className={field}
      aria-label={t('v2.multiplayer.salon.aria.pseudonymField')}
      value={draft}
      maxLength={MAX_PSEUDONYM_LENGTH}
      autoFocus
      onChange={(e) => {
        setDraft(e.target.value);
        if (pseudonymError != null) onClearPseudonymError?.();
      }}
      onBlur={commitRename}
      onKeyDown={(e) => {
        if (e.key === 'Enter') { e.preventDefault(); commitRename(); }
        if (e.key === 'Escape') setEditing(false);
      }}
    />
  ) : null;

  return (
    <SkyPage title={t('v2.multiplayer.salon.title')} titleRef={title} backTo="/">
      <div className={page}>
        {isHost && lobby.mode && onSetMode ? (
          <section>
            <h2 className={cardTitle}>{t('v2.multiplayer.mode.title')}</h2>
            <div className={card}><ModePicker value={lobby.mode} onChange={onSetMode} /></div>
          </section>
        ) : null}
        {isHost ? invitation : onClaim ? <ClaimCard onClaim={onClaim} /> : (
          <section className={cx(card, waiting)}>
            <PlayerFace pseudonym={host?.pseudonym ?? ''} seat={host ? seatOf(lobby.players, host) : 0} size={56} />
            <div className={lobby.mode ? grow : undefined}>
              {/* Both keep their place, so that the page stays still when the host goes and comes back. */}
              <div className={inTurns} role="status">
                {[
                  { now: !hostAway, title: hostStarts(host, inRace), text: inRace ? t('v2.multiplayer.mode.race.rule') : t('v2.multiplayer.salon.size', { width: lobby.gridConfig.width, height: lobby.gridConfig.height }) },
                  { now: hostAway, title: t('v2.multiplayer.salon.hostAway'), text: t(inRace ? 'v2.multiplayer.salon.hostAwayRace' : 'v2.multiplayer.salon.hostAwayGame') },
                ].map(({ now, title, text }, i) => (
                  <div key={i} className={now ? undefined : unsaid} aria-hidden={!now || undefined}>
                    <h2 className={waitingTitle}>{title}</h2>
                    <p className={playerDetail}>{text}</p>
                  </div>
                ))}
              </div>
              {lobby.mode ? <div className={waitingDrawing}><ModeDrawing mode={lobby.mode} onCard /></div> : null}
            </div>
          </section>
        )}

        <section aria-label={t('v2.multiplayer.presence.aria.players')}>
          <h2 ref={playersTitle} tabIndex={-1} className={cx(cardTitle, focusTarget)}>{t('lobby.waitingRoom.playersHeading', { current: lobby.players.length, max: MAX_PLAYERS })}</h2>
          <ul className={playersList}>
            {lobby.players.map((p) => {
              const isSelf = p.playerId === currentPlayerId;
              return (
                <PlayerRow key={p.playerId} player={p} players={lobby.players} isHost={p === host} words={
                  <>
                    {isSelf && editing ? rename : <span className={playerName}>{p.pseudonym}</span>}
                    {isSelf && pseudonymError != null ? <span className={errorText} role="alert">{pseudonymError}</span> : null}
                    {isSelf && editing ? null : <span className={playerDetail}>{isSelf ? SELF_STATE[connectionState]() : t(p.absent ? 'v2.multiplayer.salon.away' : 'v2.multiplayer.salon.online')}</span>}
                  </>
                }>
                  {isSelf && !editing ? (
                    <button type="button" className={cx(rowButton, focusable, sinks)} aria-label={t('v2.multiplayer.salon.changePseudo')} onClick={() => { setDraft(p.pseudonym); onClearPseudonymError?.(); setEditing(true); }}>
                      <PencilSimple size={22} weight="bold" aria-hidden="true" />
                    </button>
                  ) : null}
                  {isHost && !isSelf ? <RemoveButton player={p} onClick={(event) => { askedFrom.current = event.currentTarget; setRemoving(p); }} /> : null}
                </PlayerRow>
              );
            })}
            {free > 0 ? <li className={playerRow}><span className={freeSeat} aria-hidden="true"><UserPlus size={19} weight="bold" /></span><span className={playerDetail}>{t('v2.multiplayer.salon.free', { count: free })}</span></li> : null}
          </ul>
        </section>

        {isHost ? (
          <>
            <section>
              <h2 className={cardTitle}>{t('v2.custom.size')}</h2>
              <div className={card}><GridSizePicker value={lobby.gridConfig} onChange={(size) => onSetGridConfig(size.width, size.height)} /></div>
            </section>
            {/* Not `disabled`, which would take the focus away when a friend goes. */}
            <button type="button" className={cx(button, primary)} onClick={canStart && !isStarting ? onStart : undefined} aria-disabled={isStarting || !canStart || undefined} aria-busy={isStarting || undefined}>{isStarting ? t('lobby.waitingRoom.starting') : t(!canStart ? 'v2.multiplayer.race.waitsForOne' : inRace ? 'v2.multiplayer.salon.startRace' : 'v2.multiplayer.salon.start')}</button>
            <p role="status" className={srOnly}>{canStart ? '' : t('v2.multiplayer.race.waitsForOne')}</p>
          </>
        ) : invitation}

        <button type="button" className={cx(leave, focusable)} onClick={onLeave}>{t('v2.multiplayer.leave')}</button>
      </div>
      <RemovePlayerSheet player={removing} players={lobby.players} onClose={() => setRemoving(null)} onConfirm={(playerId) => { askedFrom.current = null; onRemovePlayer(playerId); }} finalFocusEl={() => (askedFrom.current?.isConnected ? askedFrom.current : playersTitle.current)} />
    </SkyPage>
  );
}
