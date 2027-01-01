// Design system v2 barrel (ADR-0072) — isolated from app layers via eslint-boundaries.
export const DESIGN_SYSTEM_VERSION = '2.0.0-alpha';

export { Cell, type CellProps, type CellState } from './components/Cell/Cell';
export { DefCell, type DefCellProps } from './components/DefCell/DefCell';
export { cellEdge, cellFace, cellRing, castsNothing, letterInk, onCellFace } from './components/Cell/cellLook';
export { type AnswerDirection } from './components/Cell/AnswerArrow';
export { Grid, type GridProps, type GridSize, renderCell } from './components/Grid/Grid';
export { type GridLayout, type GridCellSpec, resolveGrid } from './components/Grid/layout';
export { PlayGrid, type PlayGridProps, DAILY_BOARD } from './components/PlayGrid/PlayGrid';
export { Button, type ButtonProps, type ButtonVariant } from './components/Button/Button';
export { KeyboardKey, type KeyboardKeyProps, type KeyboardKeyType } from './components/KeyboardKey/KeyboardKey';
export { StatCard, type StatCardProps } from './components/StatCard/StatCard';
export { StreakPill, type StreakPillProps } from './components/StreakPill/StreakPill';
export { DifficultyDots, type DifficultyDotsProps, type DifficultyLevel } from './components/DifficultyDots/DifficultyDots';
export { CalendarDay, type CalendarDayProps, type CalendarDayState } from './components/CalendarDay/CalendarDay';
export { BottomNav, type BottomNavProps, type NavKey } from './components/BottomNav/BottomNav';
export { DailyCard, type DailyCardProps } from './components/DailyCard/DailyCard';
export { Skeleton, breathes, type SkeletonProps, type SkeletonTone } from './components/Skeleton/Skeleton';
export {
  SparrowMark,
  Wordmark,
  Lockup,
  type SparrowMarkProps,
  type WordmarkProps,
  type LockupProps,
} from './components/Lockup/Lockup';
export { NAME_LARGE } from './components/Lockup/nameLarge';
export { SparrowShapes, type SparrowPose, type SparrowShapesProps } from './components/Lockup/SparrowShapes';
export { BLOSSOM } from './look/blossom';
export { awayFromLight, castAt, litEdge, PAPER_LIGHT, SHADOWS } from './look/paperLight';
