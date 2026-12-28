import { render, screen } from '@testing-library/react';
import { useState } from 'react';
import { describe, expect, it, vi } from 'vitest';
import type { GridChange, ProgressSyncService } from '@/application/progress';
import { useStoredProgress } from '@/ui/play/useStoredProgress';

const PUZZLE = 'grid-1';

function Probe({ service }: { service: ProgressSyncService }) {
  const [last, setLast] = useState<GridChange>();
  useStoredProgress(service, PUZZLE, setLast);
  return <output>{last === undefined ? 'none' : `restarted=${last.restarted}`}</output>;
}

function stubService(getLastChange: ProgressSyncService['getLastChange']): ProgressSyncService {
  return {
    setAccount: vi.fn(),
    sync: vi.fn(async () => {}),
    schedulePush: vi.fn(),
    flushPending: vi.fn(),
    subscribe: () => () => {},
    hasCaughtUp: () => true,
    getRevision: () => 0,
    getLastChange,
  };
}

describe('useStoredProgress — catching up on what landed before the subscribe effect ran (ADR-0126 §1)', () => {
  it('replays the real change, restart included, instead of guessing it was not one', () => {
    const restart: GridChange = { puzzleId: PUZZLE, restarted: true };
    // First call is the useState initializer during render; second is the effect, after the sync landed in the gap.
    const getLastChange = vi.fn<ProgressSyncService['getLastChange']>().mockReturnValueOnce(undefined).mockReturnValue(restart);
    render(<Probe service={stubService(getLastChange)} />);
    expect(screen.getByText('restarted=true')).toBeInTheDocument();
  });

  it('stays quiet when nothing landed between render and the subscribe effect', () => {
    const getLastChange = vi.fn<ProgressSyncService['getLastChange']>().mockReturnValue(undefined);
    render(<Probe service={stubService(getLastChange)} />);
    expect(screen.getByText('none')).toBeInTheDocument();
  });

  it('does not replay a change that was already there at the first render', () => {
    const sameChange: GridChange = { puzzleId: PUZZLE, restarted: false };
    const getLastChange = vi.fn<ProgressSyncService['getLastChange']>().mockReturnValue(sameChange);
    render(<Probe service={stubService(getLastChange)} />);
    expect(screen.getByText('none')).toBeInTheDocument();
  });
});
