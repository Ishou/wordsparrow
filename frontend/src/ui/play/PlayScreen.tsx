import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Lightbulb, MagnifyingGlass, Trophy } from '@phosphor-icons/react';
import { css, cx } from 'styled-system/css';
import type { ProgressSyncService } from '@/application/progress';
import type { Position, Puzzle } from '@/domain';
import type { CustomPuzzles, DailySolutions, PuzzleRepository, PuzzleSolver, RevealedWordCell } from '@/application';
import type { AuthClient } from '@/application/auth';
import type { AnalyticsPort } from '@/application/analytics';
import type { ReportSurface, SurveyClient } from '@/application/survey';
import type { SoloEntriesStore } from '@/application/solo/SoloEntriesStore';
import type { SoundPlayer } from '@/application/session/SoundPlayer';
import type { DisplayStore } from '@/application/session/DisplayStore';
import type { SoundStore } from '@/application/session/SoundStore';
import type { Vibration } from '@/application/session/Vibration';
import type { SkipFilledStore } from '@/application/session/SkipFilledStore';
import { Button } from '@/design-system';
import { t } from '@/ui/i18n';
import { useGridNavigation, type Direction } from '@/ui/components/grid/useGridNavigation';
import { orderClues } from '@/ui/components/grid/orderClues';
import { posKey } from '@/ui/components/grid/playLayout';
import type { BoardView } from './PanZoom';
import { PuzzleBoard, type PuzzleBoardHandle } from '@/ui/components/grid/PuzzleBoard';
import { inputAt } from '@/ui/components/grid/lockedLetters';
import { useTouchPrimary, useResumeBlurOnPwa } from '@/ui/components/keyboard';
import { usePuzzleValidation } from '@/ui/components/grid/usePuzzleValidation';
import { useHintRequest } from '@/ui/components/grid/useHintRequest';
import { useGridVerification } from '@/ui/components/grid/useGridVerification';
import { ACTIVE_ASSIST_MODE } from '@/ui/components/grid/assistMode';
import { minutesLeft } from '@/ui/components/grid/AssistCooldown';
import { useAssistGate, useOptionalAuth } from '@/ui/components/auth';
import { isoUtcDate } from '@/ui/v2/dailyCalendarModel';
import { useTodayIso } from '@/ui/v2/useTodayIso';
import { SignInSheet } from '@/ui/v2/SignInSheet';
import { WinScreen } from './WinScreen';
import { cellsToReveal } from './cellsToReveal';
import { RevealButton } from './RevealButton';
import { SolutionKey } from './SolutionKey';
import { SolutionSheet } from './SolutionSheet';
import { useSolution, type SolutionOptions } from './useSolution';
import { useSolutionReading } from './useSolutionReading';
import { useDelayedAnnouncement } from './useDelayedAnnouncement';
import { useStoredProgress } from './useStoredProgress';
import { useNotice } from './useNotice';
import type { Finish } from './useFinale';
import { useWordConfirmation } from './useWordConfirmation';
import { useSoloGridAnalytics } from './useSoloGridAnalytics';
import { useGridSounds } from './useGridSounds';
import { AssistButton } from './AssistButton';
import { clueCard } from './clueCardModel';
import { useClueOnShow } from './clueOnShow';
import { messageError, messageInfo } from './messageStyles';
import { PlayLayout } from './PlayLayout';
import { PlayClockLabel, usePlayClock, useTicking } from './PlayClock';
import { useGoBack } from '@/ui/lib/useBackNavigation';
import { useIsDesktop } from '@/ui/lib/useIsDesktop';
import { dayTitle, percent } from '@/ui/home/homeModel';

// On a computer the arrows and shadows of the last cells need a little room past the page's margin.
const viewportFill = css({ flex: '1', minHeight: 0, minWidth: 0, '@media (pointer: fine) and (max-width: 1023.98px)': { minHeight: '188px', _largeText: { minHeight: '212px' } }, '@media (min-width: 1024px) and (pointer: fine)': { marginInline: '-8px' }, _lying: { gridColumn: 1, gridRow: '1 / 3' }, _largeText: { _lyingTablet: { gridColumn: 1, gridRow: 1 } }, _thumbKeys: { _lyingTablet: { gridColumn: 2, gridRow: '1 / 3' } } });
// The solution shows over the player's grid, which keeps its letters and its place under it.
const boards = css({ position: 'relative', display: 'grid', gridTemplate: 'minmax(0, 1fr) / minmax(0, 1fr)', '& > *': { gridArea: '1 / 1', minWidth: 0, minHeight: 0, display: 'flex' } });
const fill = css({ flex: 1, minWidth: 0, minHeight: 0 });
const HIDDEN = { visibility: 'hidden' } as const;
const NEVER = () => false;
// The letter arrives once the sheet no longer lies over the grid.
const AFTER_SHEET_MS = 260;
// Post-win: bottom bar becomes a single re-entry to the celebration.
// In a small window of a computer it may lie over the grid.
const resultsBtn = css({ width: '100%', gap: '9px', '@media (pointer: fine) and (max-width: 1023.98px)': { '&&': { bg: 'ws.surface' } } });


export interface PlayScreenProps {
  readonly puzzle: Puzzle;
  /** The day of a daily grid; today's when absent. */
  readonly date?: string;
  readonly puzzleSolver: PuzzleSolver;
  readonly soloEntriesStore: SoloEntriesStore;
  readonly puzzleRepository: PuzzleRepository;
  readonly customPuzzles?: CustomPuzzles;
  readonly dailySolutions?: DailySolutions;
  readonly soundPlayer?: SoundPlayer;
  readonly soundStore?: SoundStore;
  readonly displayStore?: DisplayStore;
  readonly skipFilledStore?: SkipFilledStore;
  readonly vibration?: Vibration;
  readonly surveyClient?: SurveyClient;
  readonly reportSurface?: ReportSurface;
  readonly analytics?: AnalyticsPort;
  readonly progressSyncService?: ProgressSyncService;
  readonly authClient?: AuthClient;
  /** Set on a grid another player made. */
  readonly onReportGrid?: () => void;
}

export function PlayScreen({ puzzle, date, puzzleSolver, soloEntriesStore, puzzleRepository, customPuzzles, dailySolutions, soundPlayer, soundStore, displayStore, skipFilledStore, vibration, surveyClient, reportSurface = 'daily', analytics, progressSyncService, authClient, onReportGrid }: PlayScreenProps) {
  const [winDismissed, setWinDismissed] = useState(false);
  const goBack = useGoBack();
  // Read once: midnight must not rename an open grid.
  const [day] = useState(() => date ?? isoUtcDate(new Date()));
  const [title] = useState(() => (puzzle.authored ? t('authored.play.title', { author: puzzle.authored.authorName }) : puzzle.custom ? `${puzzle.width} × ${puzzle.height}` : dayTitle(day)));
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
  useEffect(() => {
    setLockedAssistCells(loadLocked(puzzle.id));
  }, [puzzle.id, loadLocked]);

  const loadRevealed = useCallback(() => new Set(soloEntriesStore.loadRevealedCells?.(puzzle.id).map((c) => posKey(c.row, c.column))), [soloEntriesStore, puzzle.id]);
  const [revealed, setRevealed] = useState<ReadonlySet<string>>(loadRevealed);

  // Only cells validated after a real interaction animate.
  const userActedRef = useRef(false);

  const isDaily = !puzzle.custom && !puzzle.authored;
  const isPast = day < useTodayIso();
  const revealRef = useRef<SolutionOptions['onReveal']>(() => {});
  const [signingIn, setSigningIn] = useState(false);
  const source = puzzle.custom
    ? customPuzzles && (() => customPuzzles.fetchSolution(puzzle.id))
    : isDaily && isPast && dailySolutions ? () => dailySolutions.fetchSolution(day) : undefined;
  const solution = useSolution({ puzzle, source, analytics, onReveal: (...asked) => revealRef.current(...asked), onSignedOut: () => setSigningIn(true) });
  const { shown } = solution;
  const [helped, setHelped] = useState(() => soloEntriesStore.isHelped?.(puzzle.id) ?? false);
  useEffect(() => {
    if (!shown) return;
    soloEntriesStore.markHelped?.(puzzle.id);
    setHelped(true);
  }, [shown, soloEntriesStore, puzzle.id]);

  const [wonLive, setWonLive] = useState(false);
  // Resume from the persisted elapsed time (synced across devices via the progress blob) instead of restarting at 0.
  const clock = usePlayClock(() => soloEntriesStore.loadElapsed(puzzle.id));
  const reportPlayerAction = useSoloGridAnalytics({
    analytics,
    grid: puzzle,
    resumed: initialEntries.length > 0,
    finished: wonLive && !helped,
    seconds: clock.now,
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

  const { notice, say } = useNotice();
  const confirmation = useWordConfirmation({
    puzzle,
    customPuzzles,
    lockedPositions: validatedPositions,
    onCorrect: handleVerifyCorrect,
    onRestored: (row, col, letter) => {
      applyRemoteCellUpdate(row, col, letter);
      soloEntriesStore.save(puzzle.id, row, col, letter);
      checkGrid();
    },
    onWrong: (cells) => {
      boardRef.current?.leaned(cells);
      nav.wordWrong(cells.map(({ row, column: col }) => ({ row, col })));
      say(t('play.word.wrong'));
    },
  });
  confirmWordsAtRef.current = confirmation.confirmWordsAt;

  // Verify plays its own woven sweep; this one-shot ref keeps the generic word cue from doubling up on the lock it triggers.
  const suppressWordCueRef = useRef(false);
  const lettersRef = useRef(solution.lettersToCheck);
  lettersRef.current = solution.lettersToCheck;
  const accountGate = useAssistGate();
  const mustSignIn = accountGate?.signIn === true;
  const canBeFree = source !== undefined;
  const isFree = canBeFree && !solution.tooEarly;
  // Where letters can be revealed, the check is made here, without the wait of the server (ADR-0135).
  const checkedPuzzle = useMemo<Puzzle>(() => (canBeFree ? { ...puzzle, secondsUntilNextVerify: null } : puzzle), [canBeFree, puzzle]);
  const checker = useMemo<Pick<PuzzleSolver, 'verify'>>(() => (isFree ? {
    verify: async (id, cells) => {
      const answer = await lettersRef.current();
      if (answer === 'tooEarly') {
        if (!mustSignIn) return puzzleSolver.verify(id, cells);
        setSigningIn(true);
        return { cells: [], secondsUntilNextVerify: 0 };
      }
      const letterAt = new Map(answer?.cells.map((c) => [posKey(c.row, c.column), c.letter]));
      return { cells: answer ? cells.map((c) => ({ row: c.row, column: c.column, correct: letterAt.get(posKey(c.row, c.column)) === c.letter })) : [], secondsUntilNextVerify: 0 };
    },
  } : puzzleSolver), [isFree, mustSignIn, setSigningIn, puzzleSolver]);
  const verification = useGridVerification(
    checkedPuzzle,
    checker,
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
  const session = useOptionalAuth()?.state;
  // The last player still counts as signed in while the server cannot be reached.
  const isUnsure = session?.status === 'anon' && Boolean(session.lastName);
  // A custom grid is its owner's, so its help needs the account and nothing more.
  const assistGate = isFree && !(puzzle.custom && mustSignIn && !isUnsure && !solution.isKnown) ? null : accountGate;
  const askToSignIn = assistGate?.signIn ? () => setSigningIn(true) : undefined;

  // Stable ref so callbacks always read the latest validated set.
  const validatedRef = useRef(validatedPositions);
  validatedRef.current = validatedPositions;

  // Last focused cell + its axis — survive blur so the out-of-grid hint button can resolve the active word.
  const activeFocusRef = useRef<Position | null>(null);
  const activeDirectionRef = useRef<Direction>('across');

  const skipFilled = useCallback(() => skipFilledStore?.load() ?? true, [skipFilledStore]);
  const nav = useGridNavigation(puzzle, {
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
    isInputLocked: () => validation.pending || shown !== null,
    skipFilledOnAdvance: skipFilled,
  });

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
  useTicking(clock, !won && !shown);
  // Read while the board still stands where it was played, and dropped once the result has been seen.
  const finishRef = useRef<Finish | undefined>(undefined);
  const wasWon = useRef(won);
  if (won && !wasWon.current && userActedRef.current) {
    finishRef.current = { from: activeFocusRef.current ?? letterCells[0]!, place: boardRef.current?.place() };
  }
  wasWon.current = won;

  useGridSounds({ validatedCount: validatedPositions.size, won, userActedRef, soundPlayer, suppressWordCueRef });

  // Clues ordered across-then-down; drives the clue card.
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

  // The store keeps the letters in the order they were written.
  const lastEntry = initialEntries[initialEntries.length - 1];
  const { clue: displayClue, stepClue } = useClueOnShow(nav, orderedClues, { entryAt, validatedPositions, lastWritten: lastEntry && { row: lastEntry.row, col: lastEntry.column } });

  const reading = useSolutionReading({ puzzle, shown, own: nav, revealed, clues: orderedClues, clueOfOwn: displayClue });
  const [solutionView, setSolutionView] = useState<BoardView>(view);
  const solutionBoardRef = useRef<PuzzleBoardHandle>(null);
  const solutionLayerRef = useRef<HTMLDivElement>(null);
  const ownLayerRef = useRef<HTMLDivElement>(null);
  const askedFrom = useRef<Element | null>(null);
  const openSolution = () => {
    askedFrom.current = document.activeElement;
    solution.open();
  };
  const { givesLetters } = solution;
  const announce = useDelayedAnnouncement();
  revealRef.current = (part, letters) => {
    if (!displayClue) return;
    const word = displayClue.cells;
    const given = cellsToReveal(part, letters, word, nav.localCursor?.position, nav.getEntryAt);
    if (given.length === 0) return say(t('play.reveal.nothing'));
    userActedRef.current = true;
    soloEntriesStore.reveal?.(puzzle.id, given);
    for (const { row, column, letter } of given) {
      applyRemoteCellUpdate(row, column, letter);
      rewrittenRef.current(row, column);
    }
    window.setTimeout(() => given.forEach(({ row, column, letter }) => boardRef.current?.wrote(row, column, letter)), solution.step ? AFTER_SHEET_MS : 0);
    const added = given.map(({ row, column }) => posKey(row, column));
    setLockedAssistCells((before) => new Set([...before, ...added]));
    setRevealed((before) => new Set([...before, ...added]));
    setHelped(true);
    reportPlayerAction();
    checkGrid();
    const [first] = given;
    nav.goTo({ row: first!.row, col: first!.column }, displayClue.across ? 'across' : 'down');
    // The focus of the button or of the sheet goes to the letter that has just arrived.
    askedFrom.current = null;
    announce(part === 'word'
      ? t('play.reveal.said.word', { letters: word.map(({ row, col }) => letters.cells.find((c) => c.row === row && c.column === col)?.letter).join(', ') })
      : t('play.reveal.said.letter', { place: t('grid.sr.letter', { letter: first!.letter, place: word.findIndex(({ row, col }) => row === first!.row && col === first!.column) + 1, length: word.length }) }));
  };
  const givenCount = shown ? reading.given.size : null;
  useEffect(() => {
    if (givenCount !== null) announce(givenCount === 0 ? t('play.solution.shown.none') : t('play.solution.shown', { count: givenCount }));
  }, [givenCount, announce]);

  // userActedRef gates out the mount-time validation of persisted entries, so reviewing a done grid is not counted as finishing it.
  useEffect(() => {
    if (won && userActedRef.current) setWonLive(true);
  }, [won]);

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
    setRevealed(loadRevealed());
    setHelped(soloEntriesStore.isHelped?.(puzzle.id) ?? false);
    clock.set(Math.max(clock.now(), soloEntriesStore.loadElapsed(puzzle.id)));
    if (changed) checkGrid();
  });

  // Coalesce localStorage writes: every 5s while running, plus on hide/unmount so a reload resumes the time.
  useEffect(() => {
    const persist = () => {
      if (!reloadingRef.current) soloEntriesStore.saveElapsed(puzzle.id, clock.now());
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
  }, [soloEntriesStore, puzzle.id, won, clock]);

  const secondsToVerify = verification.secondsUntilNextVerify;
  const offersSolution = isFree && !won && !shown;
  const verify = won || shown ? null : ACTIVE_ASSIST_MODE === 'verify' ? (
    <AssistButton
      icon={<MagnifyingGlass size={18} weight="bold" aria-hidden="true" />}
      label={t(isDesktop ? 'play.verify.label.wide' : 'play.verify.label')}
      info={assistGate ? assistGate.reason : t(isFree ? 'play.verify.info.free' : 'play.verify.info')}
      onActivate={requestVerify}
      onSignIn={askToSignIn}
      disabled={(assistGate != null && !askToSignIn) || verification.pending || validation.pending}
      busy={verification.pending || validation.pending}
      cooling={(secondsToVerify ?? 0) > 0}
      cooldown={{
        visible: !isFree && secondsToVerify !== null,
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
      info={assistGate ? assistGate.reason : t('play.hint.info')}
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
  const assist = offersSolution ? (
    <>
      {verify}
      <RevealButton gives={givesLetters ? 'letter' : 'choice'} onClick={askToSignIn ?? (givesLetters ? () => solution.ask('letter') : openSolution)} />
    </>
  ) : verify;
  const assistError = ACTIVE_ASSIST_MODE === 'hint' ? hint.errorMessage : verification.errorMessage;

  const boardView = shown ? solutionView : view;
  const boardLook = { className: fill, padTop: 6, padBottom: isDesktop ? 6 : 8, padX: isDesktop ? 8 : 4, edgeFade: true };

  return (
    <PlayLayout
      title={title}
      progress={progress}
      time={<PlayClockLabel clock={clock} />}
      onBack={goBack}
      soundStore={soundStore}
      displayStore={displayStore}
      // What a player wrote never reaches the survey (ADR-0132).
      report={{ client: puzzle.authored ? undefined : surveyClient, surface: reportSurface, puzzleId: puzzle.id }}
      onReportGrid={onReportGrid}
      actions={offersSolution && givesLetters ? [{ icon: Lightbulb, label: t('play.reveal.other'), onClick: openSolution }] : undefined}
      clue={shown ? reading.clue && {
        ...clueCard(reading.clue, { ...reading.nav, isCellValidated: nav.isCellValidated }, () => reading.nav.cycleClue(-1), () => reading.nav.cycleClue(1)),
        given: reading.clue.cells.map(({ row, col }) => reading.given.has(posKey(row, col))),
      } : displayClue && { ...clueCard(displayClue, nav, () => stepClue(-1), () => stepClue(1)), given: displayClue.cells.map(({ row, col }) => revealed.has(posKey(row, col))), author: displayClue.byAuthor ? puzzle.authored?.authorName : undefined }}
      assist={assist}
      zoom={boardView.single ? undefined : { whole: boardView.whole, onToggle: () => (shown ? solutionBoardRef : boardRef).current?.toggleZoom() }}
      messages={
        // A header-sized slot: an assist error needs action, so it takes precedence over the generic whole-grid failure.
        won || shown ? null : assistError ? (
          <p className={messageError} role="alert">{assistError}</p>
        ) : validation.failMessage ? (
          <p className={messageInfo} role="status" aria-live="polite">{validation.failMessage}</p>
        ) : null
      }
      notice={notice}
      // They stay under the result, which fades in over them: without them the board would move just as it leaves.
      keys={shown || (won && !finishRef.current) ? undefined : { onLetter: nav.enterLetter, onBackspace: () => nav.eraseLetter() }}
      results={
        won ? (
          <Button variant="secondary" className={resultsBtn} onClick={() => setWinDismissed(false)}>
            <Trophy aria-hidden="true" weight="fill" />
            {t('play.results.cta')}
          </Button>
        ) : shown ? <SolutionKey onBack={solution.back} /> : null
      }
      board={
        <div className={cx(viewportFill, boards)}>
          <div ref={ownLayerRef} inert={shown !== null} style={shown ? HIDDEN : undefined}>
            <PuzzleBoard
              ref={boardRef}
              puzzle={puzzle}
              nav={nav}
              validatedPositions={validatedPositions}
              vibration={vibration}
              validatingPositions={confirmation.validatingPositions}
              wrongPositions={verification.wrongPositions}
              givenPositions={revealed}
              entryAt={entryAt}
              solvedDefCells={solvedDefCells}
              {...boardLook}
              onViewChange={setView}
              clueKey={displayClue?.key}
              celebrateGuard={() => userActedRef.current}
            />
          </div>
          {shown ? (
            <div ref={solutionLayerRef}>
              <PuzzleBoard
                ref={solutionBoardRef}
                puzzle={puzzle}
                nav={reading.nav}
                validatedPositions={validatedPositions}
                givenPositions={reading.given}
                readOnly
                entryAt={reading.letterAt}
                solvedDefCells={solvedDefCells}
                {...boardLook}
                onViewChange={setSolutionView}
                clueKey={reading.clue?.key}
                celebrateGuard={NEVER}
              />
            </div>
          ) : null}
        </div>
      }
      over={
        <>
          {won && !winDismissed ? (
            <WinScreen
              puzzle={puzzle}
              seconds={clock.now()}
              finish={finishRef.current}
              helped={helped}
              vibration={vibration}
              puzzleRepository={puzzleRepository}
              soloEntriesStore={soloEntriesStore}
              onReplay={handleReplay}
              onDismiss={() => {
                finishRef.current = undefined;
                setWinDismissed(true);
              }}
            />
          ) : null}
          <SignInSheet open={signingIn} authClient={authClient} onClose={() => setSigningIn(false)} title={t(puzzle.custom ? 'play.solution.signIn.title' : 'play.verify.signIn.title')} description={puzzle.custom ? t('play.solution.signIn.text') : `${t('play.verify.signIn.text')}${isDaily && dailySolutions ? ` ${t('play.solution.promise')}` : ''}`} />
          <SolutionSheet
            step={solution.step}
            state={solution.state}
            helped={helped}
            onChoose={(part) => (part === 'grid' ? solution.confirm() : solution.ask(part))}
            onShowGrid={() => solution.ask('grid')}
            onOpenNewGrid={() => window.location.assign(`/play?date=${day}`)}
            onClose={solution.close}
            finalFocusEl={() => (askedFrom.current instanceof HTMLElement && askedFrom.current.isConnected && !solutionLayerRef.current ? askedFrom.current : (solutionLayerRef.current ?? ownLayerRef.current)?.querySelector<HTMLElement>('input[tabindex="0"]') ?? null)}
          />
        </>
      }
    />
  );
}
