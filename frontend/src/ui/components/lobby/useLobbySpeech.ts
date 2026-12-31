import { useEffect, useLayoutEffect, useMemo, useRef } from 'react';
import type { GameClient } from '@/application/game';
import type { Puzzle } from '@/domain';
import type { LockedCell, PlayerId } from '@/domain/game';
import { type OrderedClue, orderClues, wordsFoundWith } from '@/ui/components/grid/orderClues';
import { t } from '@/ui/i18n';

/** Longest wait of a word that another player found: the words found meanwhile are said with it (ADR-0050). */
export const FOUND_WORDS_MS = 1500;

const LIST = new Intl.ListFormat('fr');

interface LobbySpeech {
  readonly localPlayerId: PlayerId;
  readonly inRace: boolean;
  readonly pseudonymByPlayerId: ReadonlyMap<PlayerId, string>;
  readonly puzzle: Puzzle | null;
  readonly lockedPositions: readonly LockedCell[] | undefined;
  readonly announce: (text: string) => void;
  readonly readLetterAt?: (row: number, column: number) => string;
}

const letterOnScreen = (row: number, column: number): string =>
  document.querySelector<HTMLInputElement>(`input[data-cell-kind="letter"][data-row="${row}"][data-col="${column}"]`)?.value ?? '';

/** Tells a screen reader who found which words in a shared game. */
export function useLobbySpeech(gameClient: Pick<GameClient, 'subscribe'>, speech: LobbySpeech): void {
  const { puzzle, lockedPositions } = speech;
  const clues = useMemo(() => (puzzle ? orderClues(puzzle) : []), [puzzle]);
  const now = useRef({ ...speech, clues });
  now.current = { ...speech, clues };
  // Kept beside the state: two events can come before one render.
  const locked = useRef(new Set<string>());
  useLayoutEffect(() => {
    locked.current = new Set(lockedPositions?.map(({ row, column }) => `${row},${column}`));
  }, [lockedPositions]);

  useEffect(() => {
    const waiting = new Map<PlayerId, { readonly name: string; readonly found: readonly OrderedClue[] }>();
    let timer: ReturnType<typeof setTimeout> | undefined;
    const drop = () => {
      clearTimeout(timer);
      timer = undefined;
      waiting.clear();
    };
    const sentence = (finder: PlayerId, name: string, found: readonly OrderedClue[]): string | null => {
      const { localPlayerId, readLetterAt = letterOnScreen } = now.current;
      const words = found.map(({ cells }) => cells.map(({ row, col }) => readLetterAt(row, col)).join('')).filter((word) => word !== '');
      if (words.length === 0) return null;
      const list = LIST.format(words);
      if (finder === localPlayerId) return t(words.length > 1 ? 'lobby.sr.wordsLocked' : 'lobby.sr.wordLocked', { word: list });
      return t('lobby.sr.wordFoundBy', { name, word: list });
    };
    const say = () => {
      const own = now.current.localPlayerId;
      const sentences = [...waiting].sort(([a], [b]) => Number(b === own) - Number(a === own)).flatMap(([finder, { name, found }]) => sentence(finder, name, found) ?? []);
      drop();
      if (sentences.length > 0) now.current.announce(sentences.join('. '));
    };
    const unsubscribe = gameClient.subscribe((event) => {
      // The end of the game has the last word.
      if (event.type === 'gameSolved') drop();
      if (event.type !== 'wordLocked') return;
      const { localPlayerId, inRace, pseudonymByPlayerId } = now.current;
      const isOwn = event.lockedBy === localPlayerId;
      if (inRace && !isOwn) return;
      for (const { row, column } of event.positions) locked.current.add(`${row},${column}`);
      const found = wordsFoundWith(now.current.clues, event.positions.map(({ row, column }) => ({ row, col: column })), ({ row, col }) => locked.current.has(`${row},${col}`));
      if (found.length === 0) return;
      const earlier = waiting.get(event.lockedBy);
      // Named now: they may have left by the time it is said.
      const name = earlier?.name ?? pseudonymByPlayerId.get(event.lockedBy) ?? t('lobby.sr.unknownPlayer');
      waiting.set(event.lockedBy, { name, found: [...(earlier?.found ?? []), ...found] });
      if (isOwn) say();
      else timer ??= setTimeout(say, FOUND_WORDS_MS);
    });
    return () => {
      unsubscribe();
      drop();
    };
  }, [gameClient]);
}
