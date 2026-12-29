import { useCallback, useEffect, useMemo, useRef, useState, type KeyboardEvent } from 'react';
import { Lightbulb, MagnifyingGlass, Trophy } from '@phosphor-icons/react';
import { css, cx } from 'styled-system/css';
import type { ProgressSyncService } from '@/application/progress';
import type { Position, Puzzle } from '@/domain';
import type { CustomPuzzles, PuzzleRepository, PuzzleSolver, RevealedWordCell } from '@/application';
import type { AnalyticsPort } from '@/application/analytics';
import type { ReportSurface, SurveyClient } from '@/application/survey';
import type { SoloEntriesStore } from '@/application/solo/SoloEntriesStore';
import type { SoundPlayer } from '@/application/session/SoundPlayer';
import type { SoundStore } from '@/application/session/SoundStore';
import type { Vibration } from '@/application/session/Vibration';
import type { SkipFilledStore } from '@/application/session/SkipFilledStore';
import { Button } from '@/design-system';
import { t } from '@/ui/i18n';
import { useGridNavigation, type Direction } from '@/ui/components/grid/useGridNavigation';
import { openingClue, orderClues } from '@/ui/components/grid/orderClues';
import { posKey } from '@/ui/components/grid/playLayout';
import type { BoardView } from './PanZoom';
import { PuzzleBoard, type PuzzleBoardHandle } from '@/ui/components/grid/PuzzleBoard';
import { useAdvanceOnValidation, inputAt } from '@/ui/components/grid/useAdvanceOnValidation';
import { useTypingAhead, type NoteRefused } from '@/ui/components/grid/useTypingAhead';
import { useTouchPrimary, useResumeBlurOnPwa } from '@/ui/components/keyboard';
import { usePuzzleValidation } from '@/ui/components/grid/usePuzzleValidation';
import { useHintRequest } from '@/ui/components/grid/useHintRequest';
import { useGridVerification } from '@/ui/components/grid/useGridVerification';
import { ACTIVE_ASSIST_MODE } from '@/ui/components/grid/assistMode';
import { minutesLeft } from '@/ui/components/grid/AssistCooldown';
import { useAssistGate } from '@/ui/components/auth';
import { isoUtcDate } from '@/ui/v2/dailyCalendarModel';
import { WinScreen } from './WinScreen';
import { useStoredProgress } from './useStoredProgress';
import { useNotice } from './useNotice';
import type { Finish } from './useFinale';
import { useWordConfirmation } from './useWordConfirmation';
import { useSoloGridAnalytics } from './useSoloGridAnalytics';
import { useGridSounds } from './useGridSounds';
import { AssistButton } from './AssistButton';
import { clueCard } from './clueCardModel';
import { clueOnShow, nextCell } from './clueOnShow';
import { PlayLayout } from './PlayLayout';
import { TimeLabel } from './TimeLabel';
import { formatClock } from '@/ui/lib/formatClock';
import { useGoBack } from '@/ui/lib/useBackNavigation';
import { useIsDesktop } from '@/ui/lib/useIsDesktop';
import { dayTitle, percent } from '@/ui/home/homeModel';

// On a computer the arrows and shadows of the last cells need a little room past the page's margin.
const viewportFill = css({ flex: '1', minHeight: 0, minWidth: 0, '@media (min-width: 1024px) and (pointer: fine)': { marginInline: '-8px' } });
const message = css({
  textAlign: 'center',
  padding: '3px 10px',
  borderRadius: '16px',
  fontFamily: 'wsUi',
  fontWeight: 'semibold',
  fontSize: '13px',
  lineHeight: '16px',
  textWrap: 'balance',
  border: '0.5px solid token(colors.ws.glassBorder)',
  boxShadow: '0 2px 10px rgba(33,75,64,0.22)',
});
const messageInfo = css({ color: 'ws.jadeInk', bg: 'ws.card' });
// Inline assist error (e.g. 401 → "Connecte-toi…").
const messageError = css({ color: 'ws.sakuraDark', bg: 'ws.hintErrorBg' });
// Post-win: bottom bar becomes a single re-entry to the celebration.
const resultsBtn = css({ width: '100%', gap: '9px' });


export interface PlayScreenProps {
  readonly puzzle: Puzzle;
  /** The day of a daily grid; today's when absent. */
  readonly date?: string;
  readonly puzzleSolver: PuzzleSolver;
  readonly soloEntriesStore: SoloEntriesStore;
  readonly puzzleRepository: PuzzleRepository;
  readonly customPuzzles?: CustomPuzzles;
  readonly soundPlayer?: SoundPlayer;
  readonly soundStore?: SoundStore;
  readonly skipFilledStore?: SkipFilledStore;
  readonly vibration?: Vibration;
  readonly surveyClient?: SurveyClient;
  readonly reportSurface?: ReportSurface;
  readonly analytics?: AnalyticsPort;
  readonly progressSyncService?: ProgressSyncService;
}

export function PlayScreen({ puzzle, date, puzzleSolver, soloEntriesStore, puzzleRepository, customPuzzles, soundPlayer, soundStore, skipFilledStore, vibration, surveyClient, reportSurface = 'daily', analytics, progressSyncService }: PlayScreenProps) {
  // Resume from the persisted elapsed time (synced across devices via the progress blob) instead of restarting at 0.
  const [seconds, setSeconds] = useState(() => soloEntriesStore.loadElapsed(puzzle.id));
  const [winDismissed, setWinDismissed] = useState(false);
  const goBack = useGoBack();
  // Read once: midnight must not rename an open grid.
  const [title] = useState(() => (puzzle.custom ? `${puzzle.width} × ${puzzle.height}` : dayTitle(date ?? isoUtcDate(new Date()))));
  const boardRef = useRef<PuzzleBoardHandle>(null);
  const touchPrimary = useTouchPrimary();
  // Pre-emptive blur on hide so reopening the PWA doesn't re-pop the OS keyboard (inputMode="none" is ignored on resume).
  useResumeBlurOnPwa(touchPrimary);
  const isDesktop = useIsDesktop();
  const [view, setView] = useState<BoardView>({ whole: false, single: false, far: false });

  // Persisted letters: seed the uncontrolled inputs and the auto-validation rehydration.
  const initialEntries = useMemo(() => soloEntriesStore.load(puzzle.id), [soloEntriesStore, puzzle.id]);
  const entryAt = useMemo(() => {
    const m = new Map<string, string>();
    for (const e of initialEntries) m.set(posKey(e.row, e.column), e.letter);
    return m;
  }, [initialEntries]);

  // Locked cells (assist-revealed/verified + auto-validated words) seed synchronously from the store so validated cells never paint unvalidated first.
  const loadLocked = useCallback(
    (id: string) => new Set(soloEntriesStore.loadLockedCells(id).map((c) => posKey(c.row, c.column))),
    [soloEntriesStore],
  );
  const [lockedAssistCells, setLockedAssistCells] = useState<ReadonlySet<string>>(() => loadLocked(puzzle.id));
  const [lockedLoaded, setLockedLoaded] = useState(true);
  useEffect(() => {
    setLockedAssistCells(loadLocked(puzzle.id));
    setLockedLoaded(true);
  }, [puzzle.id, loadLocked]);

  // Only cells validated after a real interaction animate.
  const userActedRef = useRef(false);

  const [wonLive, setWonLive] = useState(false);
  const reportPlayerAction = useSoloGridAnalytics({
    analytics,
    grid: puzzle,
    resumed: initialEntries.length > 0,
    finished: wonLive,
    seconds,
  });

  // On a solved verdict, lock every cell so Accueil's "Grille du jour" reads it as done and it syncs across devices (ADR-0075).
  const handleSolved = useCallback(
    (positions: ReadonlyArray<Position>) => {
      for (const p of positions) soloEntriesStore.lockCell(puzzle.id, p.row, p.col);
    },
    [soloEntriesStore, puzzle.id],
  );

  const validation = usePuzzleValidation(puzzle, puzzleSolver, handleSolved);
  const checkGrid = validation.onGridChanged;
  // A full grid left wrong says so on return; a solved one is fully locked and needs no check.
  useEffect(() => {
    const letters = puzzle.cells.filter((c) => c.kind === 'letter').length;
    if (soloEntriesStore.loadLockedCells(puzzle.id).length < letters) checkGrid();
  }, [puzzle, soloEntriesStore, checkGrid]);

  const confirmWordsAtRef = useRef<(row: number, col: number) => void>(() => {});
  const rewrittenRef = useRef<(row: number, col: number) => void>(() => {});
  const handleCellChange = useCallback(
    (row: number, col: number, letter: string | null) => {
      userActedRef.current = true;
      boardRef.current?.wrote(row, col, letter);
      rewrittenRef.current(row, col);
      reportPlayerAction();
      soloEntriesStore.save(puzzle.id, row, col, letter);
      checkGrid();
      if (letter !== null) confirmWordsAtRef.current(row, col);
    },
    [soloEntriesStore, puzzle.id, checkGrid, reportPlayerAction],
  );

  const handleHintReveal = useCallback(
    (cells: ReadonlyArray<RevealedWordCell>) => {
      for (const cell of cells) {
        const input = document.querySelector<HTMLInputElement>(
          `input[data-cell-kind="letter"][data-row="${cell.row}"][data-col="${cell.column}"]`,
        );
        if (input) input.value = cell.letter;
        soloEntriesStore.save(puzzle.id, cell.row, cell.column, cell.letter);
        soloEntriesStore.lockCell(puzzle.id, cell.row, cell.column);
      }
      setLockedAssistCells((prev) => {
        const next = new Set(prev);
        for (const cell of cells) next.add(posKey(cell.row, cell.column));
        return next;
      });
      userActedRef.current = true;
      reportPlayerAction();
      // A hint that fills the last cell triggers the whole-grid binary check.
      checkGrid();
    },
    [soloEntriesStore, puzzle.id, checkGrid, reportPlayerAction],
  );

  const handleHintConsumed = useCallback(() => soloEntriesStore.recordHintUsed(puzzle.id), [soloEntriesStore, puzzle.id]);

  const hint = useHintRequest(
    puzzle.id,
    puzzle.hintsRemaining,
    puzzleSolver,
    handleHintReveal,
    handleHintConsumed,
    puzzle.secondsUntilNextHint ?? null,
  );

  const validatedPositions = useMemo<ReadonlySet<string>>(() => {
    if (lockedAssistCells.size === 0) return validation.validated;
    if (validation.validated.size === 0) return lockedAssistCells;
    const merged = new Set<string>(validation.validated);
    for (const k of lockedAssistCells) merged.add(k);
    return merged;
  }, [validation.validated, lockedAssistCells]);

  // Verify's correct cells lock via the same persist path hint reveal uses; letters are already saved (typed by the player).
  const handleVerifyCorrect = useCallback(
    (positions: ReadonlyArray<{ row: number; column: number }>) => {
      for (const p of positions) soloEntriesStore.lockCell(puzzle.id, p.row, p.column);
      setLockedAssistCells((prev) => {
        const next = new Set(prev);
        for (const p of positions) next.add(posKey(p.row, p.column));
        return next;
      });
      userActedRef.current = true;
      checkGrid();
    },
    [soloEntriesStore, puzzle.id, checkGrid],
  );

  const refusedRef = useRef<NoteRefused>(() => {});
  const { notice, say } = useNotice();
  const confirmation = useWordConfirmation({
    puzzle,
    customPuzzles,
    lockedPositions: validatedPositions,
    onCorrect: handleVerifyCorrect,
    onRefused: (cells) => refusedRef.current(cells),
    onWrong: (cells) => {
      boardRef.current?.leaned(cells);
      say(t('play.word.wrong'));
    },
  });
  confirmWordsAtRef.current = confirmation.confirmWordsAt;

  // Verify plays its own woven sweep; this one-shot ref keeps the generic word cue from doubling up on the lock it triggers.
  const suppressWordCueRef = useRef(false);
  const verification = useGridVerification(
    puzzle,
    puzzleSolver,
    validatedPositions,
    handleVerifyCorrect,
    soundPlayer,
    suppressWordCueRef,
    ({ right, wrong }) => {
      if (right + wrong === 0) return say(t('play.verify.nothing'));
      boardRef.current?.checked();
      say(`${t('play.verify.right', { count: right })}, ${wrong === 0 ? t('play.verify.allRight') : t('play.verify.wrong', { count: wrong })}`);
    },
  );
  rewrittenRef.current = verification.noteRewritten;
  const assistGate = useAssistGate();

  // Stable ref so callbacks always read the latest validated set.
  const validatedRef = useRef(validatedPositions);
  validatedRef.current = validatedPositions;

  // Last focused cell + its axis — survive blur so the out-of-grid hint button can resolve the active word.
  const activeFocusRef = useRef<Position | null>(null);
  const activeDirectionRef = useRef<Direction>('across');

  const skipFilled = useCallback(() => skipFilledStore?.load() ?? true, [skipFilledStore]);
  const grid = useGridNavigation(puzzle, {
    onCellChange: handleCellChange,
    onFocusChange: (position, direction) => {
      if (!position) return;
      activeFocusRef.current = position;
      if (direction) activeDirectionRef.current = direction;
    },
    // Suppress the hook's keyboard-avoidance auto-scroll — the board keeps the cell in hand in view itself.
    getZoomScale: () => 2,
    isCellValidated: (row, col) => validatedRef.current.has(posKey(row, col)),
    // Freeze input while the whole-grid verdict is in flight so a late keystroke can't overwrite the last letter or void a winning validation (ADR-0076).
    isInputLocked: () => validation.pending,
    skipFilledOnAdvance: skipFilled,
  });
  const nav = useTypingAhead(grid, { enabled: puzzle.custom?.confirmWords === true, skipFilled, refusedRef });

  const { applyRemoteCellUpdate } = nav;
  // Solo resume: seed the live per-cell mirror from persisted entries, mirroring LiveCoopScreen's rejoin resync — otherwise a resumed cell's keycap tier reads `empty` until the player retypes it.
  useEffect(() => {
    for (const e of initialEntries) applyRemoteCellUpdate(e.row, e.column, e.letter);
  }, [initialEntries, applyRemoteCellUpdate]);

  const requestHint = useCallback(() => {
    const f = activeFocusRef.current;
    // Reveal re-checks the grid (ADR-0076 §7); mid-verdict that would bump requestSeqRef and drop it.
    if (!f || validatedRef.current.has(posKey(f.row, f.col)) || validation.pending) return;
    userActedRef.current = true;
    hint.request(f.row, f.col, activeDirectionRef.current);
  }, [hint, validation.pending]);

  const requestVerify = useCallback(() => {
    // Same race as requestHint: a correct-cell lock re-checks the grid mid-verdict.
    if (validation.pending) return;
    userActedRef.current = true;
    verification.verify();
  }, [verification, validation.pending]);

  const letterCells = useMemo(() => puzzle.cells.filter((c) => c.kind === 'letter').map((c) => c.position), [puzzle]);
  const letterCount = letterCells.length;
  const progress = percent(letterCells.filter(({ row, col }) => nav.getEntryAt(row, col) !== '' || validatedPositions.has(posKey(row, col))).length, letterCount);
  const won = letterCount > 0 && validatedPositions.size >= letterCount;
  // Read while the board still stands where it was played, and dropped once the result has been seen.
  const finishRef = useRef<Finish | undefined>(undefined);
  const wasWon = useRef(won);
  if (won && !wasWon.current && userActedRef.current) {
    finishRef.current = { from: activeFocusRef.current ?? letterCells[0]!, place: boardRef.current?.place() };
  }
  wasWon.current = won;

  // Shared focus-advance firewall: after a word validates, move the cursor to the next word.
  const advance = useAdvanceOnValidation({ puzzle, nav: grid, validatedPositions, currentClue: nav.currentClue, completed: won });

  useGridSounds({ validatedCount: validatedPositions.size, won, userActedRef, soundPlayer, suppressWordCueRef });

  // Clues ordered across-then-down; drives the clue card and the focus firewall.
  const orderedClues = useMemo(() => orderClues(puzzle), [puzzle]);

  // Definition cells whose every clue word is fully solved → lit "done" surface.
  const solvedDefCells = useMemo(() => {
    const wordsByDef = new Map<string, Position[][]>();
    for (const c of orderedClues) {
      const [dr, dc] = c.key.split(':');
      const defKey = `${dr},${dc}`;
      const arr = wordsByDef.get(defKey);
      if (arr) arr.push(c.cells);
      else wordsByDef.set(defKey, [c.cells]);
    }
    const done = new Set<string>();
    for (const [defKey, words] of wordsByDef) {
      if (words.every((w) => w.every((p) => validatedPositions.has(posKey(p.row, p.col))))) done.add(defKey);
    }
    return done;
  }, [orderedClues, validatedPositions]);

  const clue = nav.currentClue;
  const clueOrdinal = useMemo(() => {
    if (!clue) return -1;
    const k = `${clue.definition.position.row}:${clue.definition.position.col}:${clue.clue.arrow}`;
    return orderedClues.findIndex((c) => c.key === k);
  }, [clue, orderedClues]);

  // Rail stays mounted: shows live clue on focus, last clue on blur, where the player left off on load.
  const [lastOrdinal, setLastOrdinal] = useState(() => {
    // The store keeps the letters in the order they were written.
    const last = initialEntries[initialEntries.length - 1];
    return openingClue(orderedClues, ({ row, col }) => entryAt.has(posKey(row, col)), last && { row: last.row, col: last.column });
  });
  useEffect(() => {
    if (clueOrdinal >= 0) setLastOrdinal(clueOrdinal);
  }, [clueOrdinal]);
  const displayOrdinal = clueOrdinal >= 0 ? clueOrdinal : lastOrdinal;
  const displayClue = orderedClues[displayOrdinal];

  const { stepClue, typeLetter } = clueOnShow(nav, orderedClues, displayOrdinal);
  const jumpToClue = (dir: 1 | -1) => {
    advance.markJump(dir);
    stepClue(dir);
  };

  // step-back is baked into eraseLetter; no focus nudge needed here.
  const playBackspace = useCallback(() => {
    nav.eraseLetter();
  }, [nav]);

  const handleKeyDown = useCallback(
    (e: KeyboardEvent<HTMLInputElement>) => {
      if (e.key === 'Backspace') {
        e.preventDefault();
        playBackspace();
        return;
      }
      if (e.key === 'Tab') {
        advance.markJump(e.shiftKey ? -1 : 1);
      }
      nav.handleKeyDown(e);
    },
    [nav, playBackspace, advance],
  );

  // userActedRef gates out the mount-time validation of persisted entries, so reviewing a done grid is not counted as finishing it.
  useEffect(() => {
    if (won && userActedRef.current) setWonLive(true);
  }, [won]);

  // Desktop only: touch devices pop the native keyboard on programmatic focus despite inputMode="none".
  const didAutoFocusRef = useRef(false);
  useEffect(() => {
    if (didAutoFocusRef.current || won || !lockedLoaded || touchPrimary) return;
    const cl = [displayClue, ...orderedClues].find((c) => c && nextCell(nav, c));
    const target = cl && nextCell(nav, cl);
    if (!cl || !target) return;
    didAutoFocusRef.current = true;
    inputAt(target.row, target.col)?.focus();
    // Toggle direction when the auto-focused clue is vertical (hook starts at 'across').
    if (!cl.across) nav.toggleDirection();
  }, [displayClue, orderedClues, won, lockedLoaded, nav, touchPrimary]);

  const timeLabel = formatClock(seconds);

  useEffect(() => {
    if (won) return;
    const id = window.setInterval(() => setSeconds((s) => s + 1), 1000);
    return () => window.clearInterval(id);
  }, [won]);

  // Latest tick, so the coalesced writers read it without re-subscribing every second.
  const secondsRef = useRef(seconds);
  secondsRef.current = seconds;
  const reloadingRef = useRef(false);
  const reloadGrid = useCallback(() => {
    // Leaving the page saves the time once more, which must not be the time from before the restart.
    reloadingRef.current = true;
    window.location.reload();
  }, []);
  const handleReplay = useCallback(() => {
    soloEntriesStore.clearForPuzzle(puzzle.id);
    reloadGrid();
  }, [soloEntriesStore, puzzle.id, reloadGrid]);

  useStoredProgress(progressSyncService, puzzle.id, ({ restarted }) => {
    if (restarted) {
      reloadGrid();
      return;
    }
    const stored = new Map(soloEntriesStore.load(puzzle.id).map((e) => [posKey(e.row, e.column), e.letter]));
    let changed = false;
    for (const { kind, position } of puzzle.cells) {
      const letter = stored.get(posKey(position.row, position.col)) ?? '';
      if (kind !== 'letter' || inputAt(position.row, position.col)?.value === letter) continue;
      applyRemoteCellUpdate(position.row, position.col, letter || null);
      rewrittenRef.current(position.row, position.col);
      changed = true;
    }
    setLockedAssistCells(loadLocked(puzzle.id));
    setSeconds((s) => Math.max(s, soloEntriesStore.loadElapsed(puzzle.id)));
    if (changed) checkGrid();
  });

  // Coalesce localStorage writes: every 5s while running, plus on hide/unmount so a reload resumes the time.
  useEffect(() => {
    const persist = () => {
      if (!reloadingRef.current) soloEntriesStore.saveElapsed(puzzle.id, secondsRef.current);
    };
    const onHide = () => {
      if (document.visibilityState === 'hidden') persist();
    };
    const id = won ? undefined : window.setInterval(persist, 5000);
    document.addEventListener('visibilitychange', onHide);
    return () => {
      if (id !== undefined) window.clearInterval(id);
      document.removeEventListener('visibilitychange', onHide);
      persist();
    };
  }, [soloEntriesStore, puzzle.id, won]);

  const secondsToVerify = verification.secondsUntilNextVerify;
  const assist = won ? null : ACTIVE_ASSIST_MODE === 'verify' ? (
    <AssistButton
      icon={<MagnifyingGlass size={18} weight="bold" aria-hidden="true" />}
      label={t(isDesktop ? 'play.verify.label.wide' : 'play.verify.label')}
      info={assistGate ? assistGate.title : t('play.verify.info')}
      onActivate={requestVerify}
      disabled={assistGate != null || verification.pending || validation.pending}
      busy={verification.pending || validation.pending}
      cooling={(secondsToVerify ?? 0) > 0}
      cooldown={{
        visible: secondsToVerify !== null,
        secondsRemaining: secondsToVerify,
        intervalSeconds: 1800,
        what: t('play.verify.label'),
        label: t('play.assist.wait', { count: minutesLeft(secondsToVerify) }),
        availableAnnouncement: t('grid.verify.cooldown.available'),
      }}
    />
  ) : ACTIVE_ASSIST_MODE === 'hint' ? (
    <AssistButton
      icon={<Lightbulb size={18} weight="fill" aria-hidden="true" />}
      label={t('play.hint.label', { remaining: hint.hintsRemaining })}
      ariaLabel={t('play.hint.aria.remaining', { remaining: hint.hintsRemaining })}
      info={assistGate ? assistGate.title : t('play.hint.info')}
      onActivate={requestHint}
      disabled={assistGate != null || hint.pending || validation.pending}
      busy={hint.pending || validation.pending}
      cooling={hint.exhausted && (hint.secondsUntilNextHint ?? 0) > 0}
      cooldown={{
        visible: hint.hintsRemaining < puzzle.hintsAllowed && hint.secondsUntilNextHint !== null,
        secondsRemaining: hint.secondsUntilNextHint,
        intervalSeconds: 600,
        what: t('play.hint'),
        label: t('play.assist.wait', { count: minutesLeft(hint.secondsUntilNextHint) }),
        availableAnnouncement: 'Un indice est de nouveau disponible.',
        progressAnnouncement: `Régénération d’un indice en cours, ${hint.hintsRemaining} sur ${puzzle.hintsAllowed}.`,
      }}
    />
  ) : null;
  const assistError = ACTIVE_ASSIST_MODE === 'hint' ? hint.errorMessage : verification.errorMessage;

  return (
    <PlayLayout
      title={title}
      progress={progress}
      time={<TimeLabel label={timeLabel} />}
      onBack={goBack}
      soundStore={soundStore}
      report={{ client: surveyClient, surface: reportSurface, puzzleId: puzzle.id }}
      clue={displayClue ? clueCard(displayClue, nav, () => jumpToClue(-1), () => jumpToClue(1)) : undefined}
      assist={assist}
      zoom={view.single ? undefined : { whole: view.whole, onToggle: () => boardRef.current?.toggleZoom() }}
      messages={
        // A header-sized slot: an assist error needs action, so it takes precedence over the generic whole-grid failure.
        won ? null : assistError ? (
          <p className={cx(message, messageError)} role="alert">{assistError}</p>
        ) : validation.failMessage ? (
          <p className={cx(message, messageInfo)} role="status" aria-live="polite">{validation.failMessage}</p>
        ) : null
      }
      notice={notice}
      // They stay under the result, which fades in over them: without them the board would move just as it leaves.
      keys={won && !finishRef.current ? undefined : { onLetter: typeLetter, onBackspace: playBackspace }}
      results={
        won ? (
          <Button variant="secondary" className={resultsBtn} onClick={() => setWinDismissed(false)}>
            <Trophy aria-hidden="true" weight="fill" />
            {t('play.results.cta')}
          </Button>
        ) : null
      }
      board={
        <PuzzleBoard
          ref={boardRef}
          puzzle={puzzle}
          nav={nav}
          validatedPositions={validatedPositions}
          vibration={vibration}
          validatingPositions={confirmation.validatingPositions}
          wrongPositions={verification.wrongPositions}
          entryAt={entryAt}
          solvedDefCells={solvedDefCells}
          className={viewportFill}
          padTop={6}
          padBottom={isDesktop ? 6 : 8}
          padX={isDesktop ? 8 : 4}
          onViewChange={setView}
          clueKey={displayClue?.key}
          edgeFade
          onKeyDown={handleKeyDown}
          celebrateGuard={() => userActedRef.current}
          onBeatComplete={advance.onBeatComplete}
        />
      }
      over={
        won && !winDismissed ? (
          <WinScreen
            puzzle={puzzle}
            seconds={seconds}
            finish={finishRef.current}
            vibration={vibration}
            puzzleRepository={puzzleRepository}
            soloEntriesStore={soloEntriesStore}
            onReplay={handleReplay}
            onDismiss={() => {
              finishRef.current = undefined;
              setWinDismissed(true);
            }}
          />
        ) : null
      }
    />
  );
}
