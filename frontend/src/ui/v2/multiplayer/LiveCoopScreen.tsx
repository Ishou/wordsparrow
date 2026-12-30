import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { css, cx } from 'styled-system/css';
import { touchRoom } from '@/design-system/touchRoom';
import type { Position, Puzzle } from '@/domain';
import type { GameEvent, Unsubscribe } from '@/application/game';
import { tallyValidatedLetters } from '@/application/game';
import { seatOf, type Player, type PlayerId, type RaceStanding, type SessionId } from '@/domain/game';
import type { SoundPlayer } from '@/application/session/SoundPlayer';
import type { SoundStore } from '@/application/session/SoundStore';
import type { Vibration } from '@/application/session/Vibration';
import type { SkipFilledStore } from '@/application/session/SkipFilledStore';
import type { SurveyClient } from '@/application/survey';
import { t } from '@/ui/i18n';
import { useGridNavigation, type GridNavigation } from '@/ui/components/grid/useGridNavigation';
import { orderClues } from '@/ui/components/grid/orderClues';
import { posKey } from '@/ui/components/grid/playLayout';
import { PuzzleBoard, type PuzzleBoardHandle } from '@/ui/components/grid/PuzzleBoard';
import { useLockedLetters } from '@/ui/components/grid/lockedLetters';
import type { BoardView } from '@/ui/play/PanZoom';
import { useNotice } from '@/ui/play/useNotice';
import { useGridSounds } from '@/ui/play/useGridSounds';
import { clueCard } from '@/ui/play/clueCardModel';
import { useClueOnShow } from '@/ui/play/clueOnShow';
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
import { racersOf } from './raceModel';
import { RaceLanes, RaceTrack } from './RaceTrack';
import { useRaceActions, type RaceActions } from './useRaceActions';
import { useIsDesktop } from '@/ui/lib/useIsDesktop';

// ADR-0072 v2 co-op IN_PROGRESS screen: shared grid + presence + timer + roster, wired like prod InGameView.

// Two sentences to read, and a button that has just appeared.
const WIN_READ_MS = 4000;
const GUTTER = '14px';
// ADR-0098 §6: claim affordance for an ownerless game, non-invasive banner.
const claimBanner = css({ '@media (pointer: coarse)': { pointerEvents: 'none' }, position: 'absolute', top: '64px', left: 0, right: 0, zIndex: 5, display: 'flex', justifyContent: 'center', paddingInline: GUTTER, lg: { top: '14px' } });
const claimPill = css({ display: 'inline-flex', alignItems: 'center', gap: '10px', bg: 'ws.card', border: '0.5px solid token(colors.ws.glassBorder)', borderRadius: '999px', padding: '6px 8px 6px 14px', boxShadow: '0 2px 12px rgba(33,75,64,0.16)', fontFamily: 'wsUi', fontSize: '13px', fontWeight: 'bold', color: 'ws.jadeInk' });
const claimBtn = cx(touchRoom, css({ '--under': '12px', pointerEvents: 'auto', display: 'inline-flex', alignItems: 'center', gap: '6px', border: 'none', borderRadius: '999px', bg: 'ws.jadeInk', color: 'ws.onJadeInk', fontFamily: 'wsUi', fontWeight: 'black', fontSize: '13px', padding: '7px 14px', cursor: 'pointer', _disabled: { opacity: 0.6, cursor: 'default' }, _focusVisible: { outline: '3px solid token(colors.ws.sakuraRose)', outlineOffset: '2px' } }));
// On a computer the arrows and shadows of the last cells need a little room past the page's margin.
const viewportFill = css({ flex: '1', minHeight: 0, minWidth: 0, '@media (pointer: fine) and (max-width: 1023.98px)': { minHeight: '188px' }, '@media (min-width: 1024px) and (pointer: fine)': { marginInline: '-8px' }, _lying: { gridColumn: 1, gridRow: '1 / 3' } });

/** The grid of a player who goes to see the result of a race, and where they were in it. */
export interface GridLeft {
  readonly entries: ReadonlyArray<{ readonly row: number; readonly column: number; readonly letter: string }>;
  readonly at: GridNavigation['localCursor'];
}

export interface LiveCoopScreenProps {
  readonly puzzle: Puzzle;
  readonly startedAt: string;
  /** In a race, where everybody is: the grid is then this player's alone (ADR-0133). */
  readonly standings?: readonly RaceStanding[];
  readonly clockAheadMs?: number;
  readonly onResults?: (grid: GridLeft) => void;
  readonly resumeAt?: GridLeft['at'];
  /** Absent until everybody's place is known. */
  readonly raceActions?: Omit<RaceActions, 'currentPlayerId' | 'canSkip' | 'onGiveUp'> & { readonly onGiveUp: (grid: GridLeft) => void };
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
  standings,
  clockAheadMs,
  onResults,
  resumeAt,
  raceActions,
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
  const inRace = standings !== undefined;
  const winner = standings?.find((s) => s.rank === 1);
  // Opened again once the race is won, the grid does not tell it a second time.
  const knownWinner = useRef(winner?.playerId);
  useEffect(() => {
    if (winner && !knownWinner.current) say(t('v2.multiplayer.race.wonGoOn', { name: winner.pseudonym }), WIN_READ_MS);
    knownWinner.current = winner?.playerId;
  }, [winner, say]);
  const gone = standings?.filter((s) => s.gaveUp && s.playerId !== currentPlayerId);
  const knownGone = useRef(new Set(gone?.map((s) => s.playerId)));
  useEffect(() => {
    for (const { playerId, pseudonym } of gone ?? []) {
      if (!knownGone.current.has(playerId)) say(t('v2.multiplayer.race.nowGaveUp', { name: pseudonym }));
      knownGone.current.add(playerId);
    }
  }, [gone, say]);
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
    // All mine in a race: they stay green, as alone.
    if (inRace) return m;
    for (const cell of lockedPositions) {
      const seat = seats.get(cell.lockedBy);
      if (seat !== undefined) m.set(posKey(cell.row, cell.column), seat);
    }
    return m;
  }, [inRace, lockedPositions, players]);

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
  const nav = useGridNavigation(puzzle, {
    onCellChange: isCompleted ? undefined : handleLocalCellChange,
    onFocusChange: isCompleted ? undefined : onLocalFocusChange,
    // Suppress the hook's keyboard-avoidance auto-scroll — the board keeps the cell in hand in view itself.
    getZoomScale: () => 2,
    isCellValidated: (row, col) => validatedRef.current.has(posKey(row, col)),
    foundWordsSaidElsewhere: true,
    skipFilledOnAdvance: skipFilled,
  });

  // Inbound remote writes land directly on the uncontrolled inputs (ADR-0002 §4), never re-emitting onCellChange.
  const { applyRemoteCellUpdate, wordWrong } = nav;
  // Its identity changes with every letter, which must not end the subscription below.
  const getEntryAtRef = useRef(nav.getEntryAt);
  getEntryAtRef.current = nav.getEntryAt;
  const serverLetters = useRef(new Map<string, string>());
  useLockedLetters(validatedPositions, serverLetters, applyRemoteCellUpdate);
  // Rejoin replay resync (skips a cell with an unconfirmed local write — the snapshot can predate the post-reconnect flush and would otherwise revert it until the echo below lands).
  useEffect(() => {
    for (const e of initialEntries) {
      const key = posKey(e.row, e.column);
      serverLetters.current.set(key, e.letter);
      const pending = unconfirmedLocalWritesRef.current;
      if (pending.has(key)) {
        // The server drops what is written on a locked cell.
        if (pending.get(key) !== e.letter && !validatedRef.current.has(key)) continue;
        pending.delete(key);
      }
      applyRemoteCellUpdate(e.row, e.column, e.letter);
    }
  }, [initialEntries, applyRemoteCellUpdate]);
  // ADR-0085: the same raw stream carries `wordRejected` — answer synchronously off the server verdict.
  useEffect(() => {
    const unsubscribe = subscribeToRemoteCellUpdates((event) => {
      if (event.type === 'cellUpdated') {
        unconfirmedLocalWritesRef.current.delete(posKey(event.row, event.column));
        const key = posKey(event.row, event.column);
        writes.current.delete(key);
        writes.current.set(key, event.sessionId === sessionId);
        serverLetters.current.set(key, event.letter ?? '');
        const before = getEntryAtRef.current(event.row, event.column);
        applyRemoteCellUpdate(event.row, event.column, event.letter);
        if (event.sessionId !== sessionId && event.letter && event.letter !== before) boardRef.current?.received(event.row, event.column);
      } else if (event.type === 'lobbyState') {
        // The first snapshot of a race connection holds no letter (ADR-0133 §2).
        if (event.game?.puzzle.id !== puzzle.id || (event.mode === 'RACE' && !event.game.entries?.length)) return;
        // Here rather than with the additions above, which run after a render: a letter told in between must stay.
        const kept = new Set((event.game.entries ?? []).map((e) => posKey(e.row, e.column)));
        // Erased here and empty there: nothing is on its way that a letter told later should wait for.
        for (const [key, letter] of unconfirmedLocalWritesRef.current) {
          if (!letter && !kept.has(key)) unconfirmedLocalWritesRef.current.delete(key);
        }
        for (const [key, letter] of serverLetters.current) {
          if (!letter || kept.has(key)) continue;
          serverLetters.current.set(key, '');
          if (unconfirmedLocalWritesRef.current.get(key)) continue;
          unconfirmedLocalWritesRef.current.delete(key);
          const [row, col] = key.split(',').map(Number) as [number, number];
          applyRemoteCellUpdate(row, col, null);
        }
      } else if (event.type === 'wordRejected') {
        noteServerReject(event.positions);
        const word = new Set(event.positions.map((p) => posKey(p.row, p.column)));
        const byMe = [...writes.current].filter(([key]) => word.has(key)).at(-1)?.[1];
        if (byMe) {
          boardRef.current?.leaned(event.positions);
          wordWrong(event.positions.map(({ row, column: col }) => ({ row, col })));
          say(t('play.word.wrong'));
        }
      }
    });
    return unsubscribe;
  }, [subscribeToRemoteCellUpdates, applyRemoteCellUpdate, noteServerReject, puzzle.id, sessionId, say, wordWrong]);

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

  const orderedClues = useMemo(() => orderClues(puzzle), [puzzle]);
  const { clue: displayClue, stepClue } = useClueOnShow(nav, orderedClues, { entryAt, validatedPositions, resumeAt, lettersFollow: inRace });
  const card = displayClue ? clueCard(displayClue, nav, () => stepClue(-1), () => stepClue(1), seatAt) : undefined;

  const racers = standings && racersOf(standings, currentPlayerId);
  const won = racers?.some(({ rank }) => rank !== null) ?? false;
  const gridNow = (): GridLeft => ({
    entries: puzzle.cells.flatMap(({ kind, position: { row, col } }) => {
      const letter = kind === 'letter' ? nav.getEntryAt(row, col) : '';
      return letter ? [{ row, column: col, letter }] : [];
    }),
    at: nav.localCursor,
  });
  // The standings tell only the absence of those who still race: a cut connection tells it of the others.
  const present = players.filter((p) => !racers?.find((r) => r.playerId === p.playerId)?.offline && !presenceState.get(p.sessionId)?.connectionLost).length;
  const { actions, questions } = useRaceActions(raceActions && { ...raceActions, currentPlayerId, canSkip: present >= 2, onGiveUp: () => raceActions.onGiveUp(gridNow()) });

  return (
    <PlayLayout
      title={racers ? t('v2.multiplayer.race.title') : playingWith(players.filter((p) => p.playerId !== currentPlayerId).map((p) => p.pseudonym))}
      progress={racers ? undefined : percent(validatedPositions.size, letterCount)}
      onResults={won && onResults ? () => onResults(gridNow()) : undefined}
      time={<LiveTimer startedAt={startedAt} aheadMs={clockAheadMs} frozenAtMs={frozenAtMs} />}
      onBack={onLeave}
      onInvite={onInvite}
      actions={actions}
      soundStore={soundStore}
      report={{ client: surveyClient, surface: 'multiplayer', puzzleId: puzzle.id }}
      clue={card && { ...card, foundBy: foundBy(card, players, currentPlayerId) }}
      zoom={view.single ? undefined : { whole: view.whole, onToggle: () => boardRef.current?.toggleZoom() }}
      players={racers ? (isDesktop ? <RaceLanes racers={racers} startedAt={startedAt} /> : <RaceTrack racers={racers} won={won} />) : (
        <PlayerStrip
          players={players}
          currentPlayerId={currentPlayerId}
          typingSessionIds={typingSessionIds}
          idleSessionIds={idleSessionIds}
          disconnectingSessionIds={disconnectingSessionIds}
          scoresByPlayerId={scoresByPlayerId}
        />
      )}
      messages={connectionNotice && !isCompleted ? <p className={messageInfo} data-testid="connection-notice">{t(connectionNotice === 'lost' ? 'play.connection.lost' : 'lobby.toast.reconnected')}</p> : null}
      notice={notice}
      keys={isCompleted ? undefined : { onLetter: nav.enterLetter, onBackspace: () => nav.eraseLetter() }}
      over={<>
        {questions}
        {onClaim && isOwnerless ? (
          <div className={claimBanner}>
            <span className={claimPill}>
              {t('v2.multiplayer.coop.ownerless')}
              <button type="button" className={claimBtn} onClick={handleClaim} disabled={claiming} aria-busy={claiming || undefined}>
                {claiming ? t('v2.multiplayer.coop.claiming') : t('v2.multiplayer.coop.claim')}
              </button>
            </span>
          </div>
        ) : null}
      </>}
      board={
        <PuzzleBoard
          ref={boardRef}
          puzzle={puzzle}
          nav={nav}
          validatedPositions={validatedPositions}
          vibration={vibration}
          seatAt={seatAt}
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
          ownLocks={ownLocks}
          overlay={inRace ? null : (
            <CoopPresenceLayer
              subscribeToRemotePresence={subscribeToRemotePresence}
              currentSessionId={sessionId}
              playersBySessionId={playersBySessionId}
              validatedPositions={validatedPositions}
            />
          )}
        />
      }
    />
  );
}
