import { lazy, Suspense, useMemo, useState } from 'react';
import type { CorrectionClient } from '@/application/correction';
import type { Puzzle } from '@/domain';
import { clueKey, type OrderedClue } from '@/ui/components/grid/orderClues';
import { useLastCell } from '@/ui/components/grid/useLastCell';
import { t } from '@/ui/i18n';
import { useCapabilityGate } from '@/ui/v2/useCapabilityGate';

// Only the maintainer ever needs it, so nobody else loads it.
const ClueSheet = lazy(() => import('./ClueSheet').then((m) => ({ default: m.ClueSheet })));

interface Rewording { readonly key: string; readonly to: string }

const reword = (puzzle: Puzzle, { key, to }: Rewording): Puzzle => ({
  ...puzzle,
  cells: puzzle.cells.map((cell) => {
    if (cell.kind !== 'definition' || !cell.clues.some(({ arrow }) => clueKey(cell.position, arrow) === key)) return cell;
    const [first, second] = cell.clues.map((clue) => (clueKey(cell.position, clue.arrow) === key ? { ...clue, text: to } : clue));
    return { ...cell, clues: second ? [first!, second] : [first!] };
  }),
});

/** The grid as its clues read since the maintainer corrected them; absent `client`, or the right, leaves it as it came. */
export function useClueCorrection(puzzle: Puzzle, client: CorrectionClient | undefined) {
  const allowed = useCapabilityGate('admin:signalements') === 'allowed';
  const [rewordings, setRewordings] = useState<readonly Rewording[]>([]);
  const [open, setOpen] = useState(false);
  const worded = useMemo(() => rewordings.reduce(reword, puzzle), [rewordings, puzzle]);
  // What a player wrote is theirs (ADR-0132).
  const offered = allowed && !puzzle.authored ? client : undefined;
  return { worded, client: offered, open, setOpen, corrected: (rewording: Rewording) => setRewordings((before) => [...before, rewording]) };
}

/** The sheet of the clue in hand, over its grid. */
export function CorrectClue({ correction: { client, open, setOpen, corrected }, puzzleId, clue, word, say }: {
  readonly correction: ReturnType<typeof useClueCorrection>;
  readonly puzzleId: string;
  readonly clue: OrderedClue;
  /** Only once it is found: the sheet names it. */
  readonly word?: string;
  readonly say: (text: string) => void;
}) {
  const lastCell = useLastCell();
  const [asked, setAsked] = useState(false);
  if (open && !asked) setAsked(true);
  if (!client || !asked) return null;
  return (
    <Suspense fallback={null}>
      <ClueSheet
        open={open}
        onClose={() => setOpen(false)}
        clue={clue.text}
        owner={word ? { wordText: word } : { puzzleId }}
        correctionClient={client}
        finalFocusEl={lastCell}
        onDone={(done, _, text) => {
          if (text) corrected({ key: clue.key, to: text });
          say(t(done === 'corrected' ? 'play.correct.done' : done === 'deleted' ? 'play.correct.deleted' : 'reports.done.blocked'));
        }}
      />
    </Suspense>
  );
}
