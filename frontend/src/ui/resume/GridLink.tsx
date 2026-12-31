import type { ReactNode } from 'react';
import { Link } from '@tanstack/react-router';
import type { ResumeGrid } from '@/ui/home/homeModel';

/** Opens a grid where it is played: a received one keeps the address of its link or of its sheet. */
export function GridLink({ grid, ...props }: { readonly grid: ResumeGrid; readonly className: string; readonly children: ReactNode }) {
  if (grid.kind === 'received' && grid.paper !== undefined) return <Link to="/papier/$number" params={{ number: String(grid.paper) }} {...props} />;
  if (grid.kind === 'received') return <Link to="/pour-toi/$puzzleId" params={{ puzzleId: grid.puzzleId }} {...props} />;
  return <Link to="/play" search={grid.kind === 'custom' ? { grille: grid.puzzleId } : grid.today ? {} : { date: grid.date }} preload="intent" {...props} />;
}
