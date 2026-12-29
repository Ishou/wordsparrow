import { useCallback, useEffect, useMemo, useRef, useState, type KeyboardEvent } from 'react';
import { css, cx } from 'styled-system/css';
import { touchRoom } from '@/design-system/touchRoom';
import type { Position, Puzzle } from '@/domain';
import type { GameEvent, Unsubscribe } from '@/application/game';
import { tallyValidatedLetters } from '@/application/game';
import { seatOf, type Player, type PlayerId, type SessionId } from '@/domain/game';
import type { SoundPlayer } from '@/application/session/SoundPlayer';
import type { SoundStore } from '@/application/session/SoundStore';
import type { Vibration } from '@/application/session/Vibration';
import type { SkipFilledStore } from '@/application/session/SkipFilledStore';
import type { SurveyClient } from '@/application/survey';
import { t } from '@/ui/i18n';
import { useGridNavigation } from '@/ui/components/grid/useGridNavigation';
import { openingClue, orderClues } from '@/ui/components/grid/orderClues';
import { CELL, GAP, posKey } from '@/ui/components/grid/playLayout';
import { PuzzleBoard, type PuzzleBoardHandle } from '@/ui/components/grid/PuzzleBoard';
import { useAdvanceOnValidation } from '@/ui/components/grid/useAdvanceOnValidation';
import { useTypingAhead, type NoteRefused } from '@/ui/components/grid/useTypingAhead';
import type { BoardView } from '@/ui/play/PanZoom';
import { useNotice } from '@/ui/play/useNotice';
import { useGridSounds } from '@/ui/play/useGridSounds';
import { clueCard } from '@/ui/play/clueCardModel';
import { clueOnShow } from '@/ui/play/clueOnShow';
import { foundBy } from '@/ui/play/foundBy';
import { messageInfo } from '@/ui/play/messageStyles';
import { PlayLayout } from '@/ui/play/PlayLayout';
import { playingWith } from '@/ui/grids/gamesModel';
import { percent } from '@/ui/home/homeModel';
import { usePresenceState } from '@/ui/components/grid/usePresenceState';
import { useAnnouncer } from '@/ui/components/a11y/Announcer';
import { useCoopValidating } from './useCoopValidating';
import { CoopPresenceLayer } from './CoopPresenceLayer';
import { LiveTimer } from './LiveTimer';
import { PlayerStrip } from './PlayerStrip';
import { useIsDesktop } from '@/ui/lib/useIsDesktop';

// ADR-0072 v2 co-op IN_PROGRESS screen: shared grid + presence + timer + roster, wired like prod InGameView.

const GUTTER = '14px';
// ADR-0098 §6: claim affordance for an ownerless game, non-invasive banner.
const claimBanner = css({ '@media (pointer: coarse)': { pointerEvents: 'none' }, position: 'absolute', top: '64px', left: 0, right: 0, zIndex: 5, display: 'flex', justifyContent: 'center', paddingInline: GUTTER, lg: { top: '14px' } });
const claimPill = css({ display: 'inline-flex', alignItems: 'center', gap: '10px', bg: 'ws.card', border: '0.5px solid token(colors.ws.glassBorder)', borderRadius: '999px', padding: '6px 8px 6px 14px', boxShadow: '0 2px 12px rgba(33,75,64,0.16)', fontFamily: 'wsUi', fontSize: '13px', fontWeight: 'bold', color: 'ws.jadeInk' });
const claimBtn = cx(touchRoom, css({ '--under': '12px', pointerEvents: 'auto', display: 'inline-flex', alignItems: 'center', gap: '6px', border: 'none', borderRadius: '999px', bg: 'ws.jadeInk', color: 'ws.onJadeInk', fontFamily: 'wsUi', fontWeight: 'black', fontSize: '13px', padding: '7px 14px', cursor: 'pointer', _disabled: { opacity: 0.6, cursor: 'default' }, _focusVisible: { outline: '3px solid token(colors.ws.sakuraRose)', outlineOffset: '2px' } }));
// On a computer the arrows and shadows of the last cells need a little room past the page's margin.
const viewportFill = css({ flex: '1', minHeight: 0, minWidth: 0, '@media (min-width: 1024px) and (pointer: fine)': { marginInline: '-8px' } });

export interface LiveCoopScreenProps {
  readonly puzzle: Puzzle;
  readonly startedAt: string;
  // Authoritative duration once COMPLETED; freezes the timer and lights the grid.
  readonly frozenAtMs?: number;
  readonly isCompleted: boolean;
  readonly sessionId: SessionId;
  // ADR-0066 (e): account-scoped local identity for roster "you"/score/colour; `sessionId` stays for the cell-sync transport + presence.
  readonly currentPlayerId: PlayerId;
  readonly players: ReadonlyArray<Player>;
  readonly playersBySessionId: ReadonlyMap<SessionId, Player>;
  readonly initialEntries: ReadonlyArray<{ row: number; column: number; letter: string }>;
  readonly lockedPositions: ReadonlyArray<{ row: number; column: number; lockedBy: PlayerId }>;
  readonly onCellChange: (row: number, col: number, letter: string | null) => void;
  readonly onLocalFocusChange: (position: Position | null, direction: 'across' | 'down' | null) => void;
  readonly subscribeToRemoteCellUpdates: (handler: (event: GameEvent) => void) => Unsubscribe;
  readonly subscribeToRemotePresence: (handler: (event: GameEvent) => void) => Unsubscribe;
  readonly onLeave: () => void;
  /** Absent once the game is full. */
  readonly onInvite?: () => void;
  // ADR-0098 §6: snapshot-authoritative ownerless flag (drives the claim banner on reload/re-entry); live `ownershipChanged` is applied on top.
  readonly ownerless?: boolean;
  // ADR-0098 §6: claim ownership of a now-ownerless game.
  readonly onClaim?: () => Promise<void>;
  /** Announced by its owner; shown where a message hides neither the keys nor the grid. */
  readonly connectionNotice?: 'lost' | 'restored' | null;
  readonly soundPlayer?: SoundPlayer;
  readonly soundStore?: SoundStore;
  readonly skipFilledStore?: SkipFilledStore;
  readonly vibration?: Vibration;
  readonly surveyClient?: SurveyClient;
}

export function LiveCoopScreen({
  puzzle,
  startedAt,
  frozenAtMs,
  isCompleted,
  sessionId,
  currentPlayerId,
  players,
  playersBySessionId,
  initialEntries,
  lockedPositions,
  onCellChange,
  onLocalFocusChange,
  subscribeToRemoteCellUpdates,
  subscribeToRemotePresence,
  onLeave,
  onInvite,
  ownerless = false,
  onClaim,
  connectionNotice = null,
  soundPlayer,
  soundStore,
  skipFilledStore,
  vibration,
  surveyClient,
}: LiveCoopScreenProps) {
  const boardRef = useRef<PuzzleBoardHandle>(null);
  const { notice, say } = useNotice();
  // The verdict on a word goes to every player; only the one who wrote its last letter is told.
  const writes = useRef(new Map<string, boolean>());
  const isDesktop = useIsDesktop();
  const [view, setView] = useState<BoardView>({ whole: false, single: false, far: false });

  const entryAt = useMemo(() => {
    const m = new Map<string, string>();
    for (const e of initialEntries) m.set(posKey(e.row, e.column), e.letter);
    return m;
  }, [initialEntries]);

  // Server-locked cells (per-word `wordLocked`); COMPLETED lights every letter.
  const validatedPositions = useMemo<ReadonlySet<string>>(() => {
    const set = new Set<string>();
    for (const p of lockedPositions) set.add(posKey(p.row, p.column));
    if (isCompleted) {
      for (const c of puzzle.cells) {
        if (c.kind === 'letter') set.add(posKey(c.position.row, c.position.col));
      }
    }
    return set;
  }, [isCompleted, lockedPositions, puzzle.cells]);

  const letterCount = useMemo(() => puzzle.cells.filter((c) => c.kind === 'letter').length, [puzzle]);

  const seatAt = useMemo<ReadonlyMap<string, number>>(() => {
    const seats = new Map(players.map((p) => [p.playerId, seatOf(players, p)]));
    const m = new Map<string, number>();
    for (const cell of lockedPositions) {
      const seat = seats.get(cell.lockedBy);
      if (seat !== undefined) m.set(posKey(cell.row, cell.column), seat);
    }
    return m;
  }, [lockedPositions, players]);

  const ownLocks = useMemo<ReadonlySet<string>>(
    () => new Set(lockedPositions.filter((p) => p.lockedBy === currentPlayerId).map((p) => posKey(p.row, p.column))),
    [lockedPositions, currentPlayerId],
  );

  const scoresByPlayerId = useMemo(() => tallyValidatedLetters(lockedPositions), [lockedPositions]);

  const validatedRef = useRef(validatedPositions);
  validatedRef.current = validatedPositions;

  // Word pulses as cells lock (any player's); the win cue fires at the lobby route (this screen unmounts into Résultats).
  useGridSounds({ validatedCount: validatedPositions.size, won: false, soundPlayer });

  // Discreet "checking…" pulse on a word the local player just completed, until the server locks it (or a safety window passes).
  const { validating, noteLocalFill, noteServerReject } = useCoopValidating(puzzle, validatedPositions);
  // Cells written locally but not yet echoed back by the server — lets the rejoin replay resync (below) tell a stale pre-flush snapshot apart from a confirmed value.
  const unconfirmedLocalWritesRef = useRef(new Map<string, string | null>());
  const handleLocalCellChange = useCallback(
    (row: number, col: number, letter: string | null) => {
      unconfirmedLocalWritesRef.current.set(posKey(row, col), letter);
      boardRef.current?.wrote(row, col, letter);
      onCellChange(row, col, letter);
      if (!letter) return;
      const key = posKey(row, col);
      writes.current.delete(key);
      writes.current.set(key, true);
      noteLocalFill(row, col);
    },
    [onCellChange, noteLocalFill],
  );

  const skipFilled = useCallback(() => skipFilledStore?.load() ?? true, [skipFilledStore]);
  const grid = useGridNavigation(puzzle, {
    onCellChange: isCompleted ? undefined : handleLocalCellChange,
    onFocusChange: isCompleted ? undefined : onLocalFocusChange,
    // Suppress the hook's keyboard-avoidance auto-scroll — the board keeps the cell in hand in view itself.
    getZoomScale: () => 2,
    isCellValidated: (row, col) => validatedRef.current.has(posKey(row, col)),
    skipFilledOnAdvance: skipFilled,
  });
  const refusedRef = useRef<NoteRefused>(() => {});
  const nav = useTypingAhead(grid, { enabled: !isCompleted, skipFilled, refusedRef });

  // Inbound remote writes land directly on the uncontrolled inputs (ADR-0002 §4), never re-emitting onCellChange.
  const { applyRemoteCellUpdate } = nav;
  // Its identity changes with every letter, which must not end the subscription below.
  const getEntryAtRef = useRef(nav.getEntryAt);
  getEntryAtRef.current = nav.getEntryAt;
  // Rejoin replay resync (skips a cell with an unconfirmed local write — the snapshot can predate the post-reconnect flush and would otherwise revert it until the echo below lands).
  useEffect(() => {
    for (const e of initialEntries) {
      const key = posKey(e.row, e.column);
      const pending = unconfirmedLocalWritesRef.current;
      if (pending.has(key)) {
        if (pending.get(key) !== e.letter) continue;
        pending.delete(key);
      }
      applyRemoteCellUpdate(e.row, e.column, e.letter);
    }
  }, [initialEntries, applyRemoteCellUpdate]);
  // ADR-0085: the same raw stream carries `wordRejected` — answer synchronously off the server verdict.
  useEffect(() => {
    const unsubscribe = subscribeToRemoteCellUpdates((event) => {
      if (event.type === 'cellUpdated') {
        if (event.sessionId === sessionId) unconfirmedLocalWritesRef.current.delete(posKey(event.row, event.column));
        const key = posKey(event.row, event.column);
        writes.current.delete(key);
        writes.current.set(key, event.sessionId === sessionId);
        const before = getEntryAtRef.current(event.row, event.column);
        applyRemoteCellUpdate(event.row, event.column, event.letter);
        if (event.sessionId !== sessionId && event.letter && event.letter !== before) boardRef.current?.received(event.row, event.column);
      } else if (event.type === 'wordRejected') {
        noteServerReject(event.positions);
        const word = new Set(event.positions.map((p) => posKey(p.row, p.column)));
        const byMe = [...writes.current].filter(([key]) => word.has(key)).at(-1)?.[1];
        if (byMe) {
          boardRef.current?.leaned(event.positions);
          say(t('play.word.wrong'));
        }
        refusedRef.current(event.positions);
      }
    });
    return unsubscribe;
  }, [subscribeToRemoteCellUpdates, applyRemoteCellUpdate, noteServerReject, sessionId, say]);

  // ADR-0098 §6: ownerless is snapshot-authoritative (works on reload/re-entry); a live `ownershipChanged` frame then overrides it (`undefined` = no live signal yet ⇒ fall back to the snapshot).
  const [liveOwnerUserId, setLiveOwnerUserId] = useState<string | null | undefined>(undefined);
  const [claiming, setClaiming] = useState(false);
  useEffect(() => {
    const unsubscribe = subscribeToRemoteCellUpdates((event) => {
      if (event.type === 'ownershipChanged') setLiveOwnerUserId(event.newOwnerUserId);
    });
    return unsubscribe;
  }, [subscribeToRemoteCellUpdates]);
  const isOwnerless = liveOwnerUserId !== undefined ? liveOwnerUserId === null : ownerless;
  const handleClaim = useCallback(() => {
    if (!onClaim || claiming) return;
    setClaiming(true);
    // ADR-0098 §6: success broadcasts `ownershipChanged`, flipping `isOwnerless` false and hiding this button.
    onClaim().finally(() => setClaiming(false));
  }, [onClaim, claiming]);

  // Peer presence state → typing/idle/lost sets for the roster strip + grid badges.
  const presenceState = usePresenceState(subscribeToRemotePresence, sessionId);
  const typingSessionIds = useMemo(() => {
    const set = new Set<SessionId>();
    for (const [sid, st] of presenceState) if (st.typing) set.add(sid);
    return set;
  }, [presenceState]);
  const idleSessionIds = useMemo(() => {
    const set = new Set<SessionId>();
    for (const [sid, st] of presenceState) if (st.idle) set.add(sid);
    return set;
  }, [presenceState]);
  const disconnectingSessionIds = useMemo(() => {
    const set = new Set<SessionId>();
    for (const [sid, st] of presenceState) if (st.connectionLost) set.add(sid);
    return set;
  }, [presenceState]);

  // ADR-0050: announce completion once (join/leave + mot validé already announced inside useLobbyConnection).
  const announcer = useAnnouncer();
  const announcedSolvedRef = useRef(false);
  useEffect(() => {
    if (isCompleted && !announcedSolvedRef.current) {
      announcedSolvedRef.current = true;
      announcer.say(t('v2.multiplayer.coop.sr.solved'));
    }
  }, [isCompleted, announcer]);

  // ADR-0098 §6 / ADR-0050: the claim banner is a visual overlay, so announce the ownerless transition for screen readers.
  useEffect(() => {
    if (isOwnerless) announcer.say(t('v2.multiplayer.coop.ownerless'));
  }, [isOwnerless, announcer]);

  const clue = nav.currentClue;
  // Shared focus-advance firewall: a server `wordLocked` advances the cursor to the next word, same as solo.
  const advance = useAdvanceOnValidation({ puzzle, nav: grid, validatedPositions, currentClue: clue, completed: isCompleted, ownLocks });
  const orderedClues = useMemo(() => orderClues(puzzle), [puzzle]);
  // Clue ordinal among all across-then-down clues — drives the rail counter, same as solo PlayScreen.
  const clueOrdinal = useMemo(() => {
    if (!clue) return -1;
    const k = `${clue.definition.position.row}:${clue.definition.position.col}:${clue.clue.arrow}`;
    return orderedClues.findIndex((c) => c.key === k);
  }, [clue, orderedClues]);

  // Rail stays mounted from init (before any focus) so the board fit reserves its height and never shifts when it later appears — same sticky-fallback as solo PlayScreen. Shows the live clue on focus, the last clue on blur, the first unfilled clue on load.
  const [lastOrdinal, setLastOrdinal] = useState(() => openingClue(orderedClues, ({ row, col }) => entryAt.has(posKey(row, col))));
  useEffect(() => {
    if (clueOrdinal >= 0) setLastOrdinal(clueOrdinal);
  }, [clueOrdinal]);
  const displayOrdinal = clueOrdinal >= 0 ? clueOrdinal : lastOrdinal;
  const displayClue = orderedClues[displayOrdinal];

  const { stepClue, typeLetter } = clueOnShow(nav, orderedClues, displayOrdinal);
  const card = displayClue ? clueCard(displayClue, nav, () => stepClue(-1), () => stepClue(1), seatAt) : undefined;

  const handleKeyDown = useCallback(
    (e: KeyboardEvent<HTMLInputElement>) => {
      if (e.key === 'Tab') advance.markJump(e.shiftKey ? -1 : 1);
      nav.handleKeyDown(e);
    },
    [nav, advance],
  );

  return (
    <PlayLayout
      title={playingWith(players.filter((p) => p.playerId !== currentPlayerId).map((p) => p.pseudonym))}
      progress={percent(validatedPositions.size, letterCount)}
      time={<LiveTimer startedAt={startedAt} frozenAtMs={frozenAtMs} />}
      onBack={onLeave}
      onInvite={onInvite}
      soundStore={soundStore}
      report={{ client: surveyClient, surface: 'multiplayer', puzzleId: puzzle.id }}
      clue={card && { ...card, foundBy: foundBy(card, players, currentPlayerId) }}
      zoom={view.single ? undefined : { whole: view.whole, onToggle: () => boardRef.current?.toggleZoom() }}
      players={
        <PlayerStrip
          players={players}
          currentPlayerId={currentPlayerId}
          typingSessionIds={typingSessionIds}
          idleSessionIds={idleSessionIds}
          disconnectingSessionIds={disconnectingSessionIds}
          scoresByPlayerId={scoresByPlayerId}
        />
      }
      messages={connectionNotice && !isCompleted ? <p className={messageInfo} data-testid="connection-notice">{t(connectionNotice === 'lost' ? 'play.connection.lost' : 'lobby.toast.reconnected')}</p> : null}
      notice={notice}
      keys={isCompleted ? undefined : { onLetter: typeLetter, onBackspace: () => nav.eraseLetter() }}
      over={
        onClaim && isOwnerless ? (
          <div className={claimBanner}>
            <span className={claimPill}>
              {t('v2.multiplayer.coop.ownerless')}
              <button type="button" className={claimBtn} onClick={handleClaim} disabled={claiming} aria-busy={claiming || undefined}>
                {claiming ? t('v2.multiplayer.coop.claiming') : t('v2.multiplayer.coop.claim')}
              </button>
            </span>
          </div>
        ) : null
      }
      board={
        <PuzzleBoard
          ref={boardRef}
          puzzle={puzzle}
          nav={nav}
          validatedPositions={validatedPositions}
          vibration={vibration}
          seatAt={seatAt}
          movedByOther={advance.movedByOther}
          validatingPositions={validating}
          entryAt={entryAt}
          className={viewportFill}
          // Room to bring the first row out from under the claim banner.
          padTop={!isDesktop && onClaim && isOwnerless ? 50 : 6}
          padBottom={isDesktop ? 6 : 8}
          padX={isDesktop ? 8 : 4}
          onViewChange={setView}
          clueKey={displayClue?.key}
          edgeFade
          onKeyDown={handleKeyDown}
          ownLocks={ownLocks}
          onBeatComplete={advance.onBeatComplete}
          overlay={
            <CoopPresenceLayer
              subscribeToRemotePresence={subscribeToRemotePresence}
              currentSessionId={sessionId}
              playersBySessionId={playersBySessionId}
              validatedPositions={validatedPositions}
              cellSize={CELL}
              gap={GAP}
            />
          }
        />
      }
    />
  );
}
