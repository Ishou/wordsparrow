import { useEffect, useRef, useState } from 'react';
import { ArrowsClockwise, Copy, Eye, EyeSlash, PencilSimple, ShareNetwork } from '@phosphor-icons/react';
import { css, cx } from 'styled-system/css';
import type { ConnectionState } from '@/application/game';
import { MAX_PLAYERS, MAX_PSEUDONYM_LENGTH, seatOf, type Lobby, type LobbyMode, type PlayerId, type Pseudonym } from '@/domain/game';
import { focusable, sinks } from '@/ui/home/homeStyles';
import { t } from '@/ui/i18n';
import { useCanNativeShare, type ShareInviteResult } from '@/ui/lib/shareInvite';
import { button, errorText, field, pastWords, primary } from '@/ui/page/pageStyles';
import { PlainField } from '@/ui/page/PlainField';
import { PlayerFace } from '@/ui/page/PlayerFace';
import { SkyPage } from '@/ui/page/SkyPage';
import { cardTitle, plainCard } from '@/ui/player/SettingsRow';
import { GridSizePicker } from '@/ui/v2/GridSizePicker';
import { ClaimButton } from './ClaimButton';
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
  readonly isRotating: boolean;
  readonly onRename: (pseudonym: Pseudonym) => void;
  readonly onSetGridConfig: (width: number, height: number) => void;
  /** The choice of the game shows only when the server gives a mode and the page can change it. */
  readonly onSetMode?: (mode: LobbyMode) => void;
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

const page = css({ display: 'flex', flexDirection: 'column', gap: '20px' });
const card = cx(plainCard, css({ padding: '18px' }));
const cardHead = css({ '--under': '0px', display: 'flex', alignItems: 'center', justifyContent: 'space-between', minHeight: '44px', margin: '-8px 0 0', '& > h2': { margin: 0, fontSize: '15px', fontWeight: 'black' } });
const headAction = css({ display: 'inline-flex', alignItems: 'center', gap: '7px', minHeight: '44px', padding: 0, border: 0, borderRadius: '10px', bg: 'transparent', color: 'ws.text', fontFamily: 'wsUi', fontSize: '15px', fontWeight: 'black', cursor: 'pointer', _disabled: { opacity: 0.55, cursor: 'not-allowed' } });
const codeRow = css({ '--under': '0px', display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '12px', margin: '0 -4px 14px 0' });
const code = css({ margin: 0, fontFamily: 'wsDisplay', fontSize: '36px', fontWeight: 'semibold', lineHeight: '44px', letterSpacing: '0.12em' });
const iconButton = css({ display: 'flex', alignItems: 'center', justifyContent: 'center', width: '44px', height: '44px', flex: 'none', padding: 0, border: 0, borderRadius: '50%', bg: 'ws.surfaceSoft', color: 'ws.text', cursor: 'pointer' });
const share = css({ bg: 'ws.modeMulti', color: 'white' });
const copied = css({ margin: '10px 0 0', fontSize: '15px', fontWeight: 'bold', textAlign: 'center', _empty: { display: 'none' } });
const waiting = css({ display: 'flex', alignItems: 'center', gap: '16px' });
const claimCard = css({ display: 'flex', flexDirection: 'column', gap: '14px', textAlign: 'center' });
const grow = css({ flex: 1, minWidth: 0 });
const waitingDrawing = css({ marginTop: '12px' });
const waitingTitle = css({ margin: 0, fontFamily: 'wsDisplay', fontSize: '21px', fontWeight: 'semibold', lineHeight: '1.2', overflowWrap: 'anywhere' });
const list = cx(plainCard, css({ listStyle: 'none', margin: 0, padding: '4px 18px', '& > :not(:last-child)': { borderBottom: '1px solid token(colors.ws.line)' } }));
const row = css({ display: 'flex', alignItems: 'center', gap: '13px', minHeight: '64px', padding: '8px 0' });
const words = css({ flex: 1, minWidth: 0 });
const name = css({ display: 'block', fontSize: '16px', fontWeight: 'black', lineHeight: '22px', overflowWrap: 'anywhere' });
const detail = css({ display: 'block', margin: 0, fontSize: '14px', fontWeight: 'bold', lineHeight: '19px', color: 'ws.textMuted' });
const hostBadge = css({ flex: 'none', padding: '4px 10px', borderRadius: '9px', bg: 'ws.markerSoft', color: 'ws.onMarkerSoft', fontSize: '13.5px', fontWeight: 'black' });
const freeSeat = css({ width: '40px', height: '40px', flex: 'none', borderRadius: '50%', border: '2px dashed token(colors.ws.textMuted)' });
const leave = css({ alignSelf: 'center', minHeight: '44px', padding: '0 10px', border: 0, borderRadius: '12px', bg: 'transparent', color: 'ws.text', fontFamily: 'wsUi', fontSize: '16px', fontWeight: 'black', textDecoration: 'underline', textUnderlineOffset: '4px', cursor: 'pointer' });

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
  isRotating,
  onRename,
  onSetGridConfig,
  onSetMode,
  onStart,
  onRotateCode,
  onCopyShareUrl,
  onClaim,
  onLeave,
  onClearPseudonymError,
}: SalonScreenProps) {
  const title = useTitleAfterClaim(onClaim !== undefined);
  const inRace = lobby.mode === 'RACE';
  const host = onClaim ? undefined : lobby.players.find((p) => p.sessionId === lobby.ownerSessionId);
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

  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState<string>(me?.pseudonym ?? '');
  const commitRename = () => {
    const trimmed = draft.trim();
    if (me && trimmed.length > 0 && trimmed !== me.pseudonym && trimmed.length <= MAX_PSEUDONYM_LENGTH) {
      onRename(trimmed as Pseudonym);
    }
    setEditing(false);
  };


  const invitation = lobby.code != null ? (
    <section className={cx(card, pastWords)} aria-label={t('lobby.waitingRoom.codeLabel')}>
      <div className={cardHead}>
        <h2>{t('lobby.waitingRoom.codeLabel')}</h2>
        {isHost ? (
          <button type="button" className={cx(headAction, focusable)} onClick={onRotateCode} disabled={isRotating} aria-busy={isRotating || undefined}>
            <ArrowsClockwise size={17} weight="bold" aria-hidden="true" />
            {isRotating ? t('v2.multiplayer.salon.rotating') : t('v2.multiplayer.salon.rotate')}
          </button>
        ) : null}
      </div>
      <div className={codeRow}>
        <p className={code}>{codeRevealed ? lobby.code : '•'.repeat(lobby.code.length)}</p>
        <button type="button" className={cx(iconButton, focusable, sinks)} onClick={() => setCodeRevealed((v) => !v)} aria-label={codeRevealed ? t('lobby.aria.hideCode') : t('lobby.aria.showCode')}>
          {codeRevealed ? <EyeSlash size={21} weight="bold" aria-hidden="true" /> : <Eye size={21} weight="bold" aria-hidden="true" />}
        </button>
      </div>
      <button type="button" className={cx(button, share)} onClick={handleCopy}>
        {canShare ? <ShareNetwork size={20} weight="bold" aria-hidden="true" /> : <Copy size={20} weight="bold" aria-hidden="true" />}
        {canShare ? t('lobby.waitingRoom.share') : t('lobby.waitingRoom.copy')}
      </button>
      <p role="status" className={copied}>{justCopied ? t('lobby.waitingRoom.copied') : ''}</p>
    </section>
  ) : null;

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
        {isHost ? invitation : onClaim ? (
          <section className={cx(card, claimCard)}>
            <h2 className={waitingTitle}>{t('v2.multiplayer.coop.ownerless')}</h2>
            <ClaimButton className={cx(button, primary)} onClaim={onClaim} />
          </section>
        ) : (
          <section className={cx(card, waiting)}>
            <PlayerFace pseudonym={host?.pseudonym ?? ''} seat={host ? seatOf(lobby.players, host) : 0} size={56} />
            <div className={lobby.mode ? grow : undefined}>
              <h2 className={waitingTitle}>{hostStarts(lobby.players, lobby.ownerSessionId, inRace)}</h2>
              <p className={detail}>{inRace ? t('v2.multiplayer.mode.race.rule') : t('v2.multiplayer.salon.size', { width: lobby.gridConfig.width, height: lobby.gridConfig.height })}</p>
              {lobby.mode ? <div className={waitingDrawing}><ModeDrawing mode={lobby.mode} onCard /></div> : null}
            </div>
          </section>
        )}

        <section aria-label={t('v2.multiplayer.presence.aria.players')}>
          <h2 className={cardTitle}>{t('lobby.waitingRoom.playersHeading', { current: lobby.players.length, max: MAX_PLAYERS })}</h2>
          <ul className={list}>
            {lobby.players.map((p) => {
              const isSelf = p.playerId === currentPlayerId;
              return (
                <li key={p.playerId} className={row}>
                  <PlayerFace pseudonym={p.pseudonym} seat={seatOf(lobby.players, p)} size={40} />
                  <span className={words}>
                    {isSelf && editing ? rename : <span className={name}>{p.pseudonym}</span>}
                    {isSelf && pseudonymError != null ? <span className={errorText} role="alert">{pseudonymError}</span> : null}
                    {isSelf && editing ? null : <span className={detail}>{isSelf ? SELF_STATE[connectionState]() : t('v2.multiplayer.salon.online')}</span>}
                  </span>
                  {p === host ? <span className={hostBadge}>{t('v2.multiplayer.host.badge')}</span> : null}
                  {isSelf && !editing ? (
                    <button type="button" className={cx(iconButton, focusable, sinks)} aria-label={t('v2.multiplayer.salon.changePseudo')} onClick={() => { setDraft(p.pseudonym); onClearPseudonymError?.(); setEditing(true); }}>
                      <PencilSimple size={20} weight="bold" aria-hidden="true" />
                    </button>
                  ) : null}
                </li>
              );
            })}
            {free > 0 ? <li className={row}><span className={freeSeat} aria-hidden="true" /><span className={detail}>{t('v2.multiplayer.salon.free', { count: free })}</span></li> : null}
          </ul>
        </section>

        {isHost ? (
          <>
            <section>
              <h2 className={cardTitle}>{t('v2.custom.size')}</h2>
              <div className={card}><GridSizePicker value={lobby.gridConfig} onChange={(size) => onSetGridConfig(size.width, size.height)} /></div>
            </section>
            <button type="button" className={cx(button, primary)} onClick={onStart} disabled={isStarting} aria-busy={isStarting || undefined}>{isStarting ? t('lobby.waitingRoom.starting') : t(inRace ? 'v2.multiplayer.salon.startRace' : 'v2.multiplayer.salon.start')}</button>
          </>
        ) : invitation}

        <button type="button" className={cx(leave, focusable)} onClick={onLeave}>{t('v2.multiplayer.leave')}</button>
      </div>
    </SkyPage>
  );
}
