import type { BillingCadence } from '@/application/billing';
import type { AnalyticsPort } from './index';

// The one place that spells the `frontend:<event>:v<n>` names of docs/analytics/event-taxonomy.md.
const CATEGORY = 'frontend';
const GRID_STARTED = 'grid_started:v1';
const GRID_FINISHED = 'grid_finished:v1';

type Properties = Readonly<Record<string, string | number>>;

function emit(analytics: AnalyticsPort, action: string, properties: Properties, value?: number): void {
  const name = Object.entries(properties)
    .map(([key, v]) => `${key}=${v}`)
    .join(';');
  analytics.trackEvent(CATEGORY, action, name, value);
}

export interface GridSize {
  readonly width: number;
  readonly height: number;
  // Set on a grid the player started at their own size (ADR-0128).
  readonly custom?: object;
  // Set on a grid made from a player's own words (ADR-0132).
  readonly authored?: object;
  // Set on the grid of a printed sheet (ADR-0136).
  readonly paper?: object;
}

const soloMode = ({ custom, authored, paper }: GridSize) => (paper ? 'paper' : authored ? 'authored' : custom ? 'custom' : 'solo');

export function trackSoloGridStarted(analytics: AnalyticsPort, grid: GridSize): void {
  emit(analytics, GRID_STARTED, { gridSize: `${grid.width}x${grid.height}`, mode: soloMode(grid) });
}

export function trackSoloGridResumed(analytics: AnalyticsPort, grid: GridSize): void {
  emit(analytics, 'grid_resumed:v1', { gridSize: `${grid.width}x${grid.height}`, mode: soloMode(grid) });
}

export function trackSoloGridFinished(analytics: AnalyticsPort, grid: GridSize, seconds: number): void {
  emit(analytics, GRID_FINISHED, { gridSize: `${grid.width}x${grid.height}`, mode: soloMode(grid) }, seconds);
}

export type SolutionPart = 'letter' | 'word' | 'grid';

export function trackSolutionViewed(analytics: AnalyticsPort, grid: GridSize, part: SolutionPart): void {
  emit(analytics, 'solution_viewed:v1', { gridSize: `${grid.width}x${grid.height}`, part });
}

type Size = Pick<GridSize, 'width' | 'height'>;
type GroupMode = 'group' | 'race';

export function trackGroupGridStarted(analytics: AnalyticsPort, grid: Size, mode: GroupMode): void {
  emit(analytics, GRID_STARTED, { gridSize: `${grid.width}x${grid.height}`, mode });
}

export function trackGroupGridFinished(analytics: AnalyticsPort, grid: Size, mode: GroupMode, seconds: number): void {
  emit(analytics, GRID_FINISHED, { gridSize: `${grid.width}x${grid.height}`, mode }, seconds);
}

export function trackAuthoredCreated(analytics: AnalyticsPort, grid: Size): void {
  emit(analytics, 'authored_created:v1', { gridSize: `${grid.width}x${grid.height}` });
}

export function trackAuthoredSent(analytics: AnalyticsPort, named: boolean): void {
  emit(analytics, 'authored_sent:v1', {});
  emit(analytics, 'authored_sent:v2', { named: named ? 'yes' : 'no' });
}

export function trackAuthoredOpened(analytics: AnalyticsPort): void {
  emit(analytics, 'authored_opened:v1', {});
}

export function trackPlayerRemoved(analytics: AnalyticsPort, where: 'waiting_room' | GroupMode): void {
  emit(analytics, 'player_removed:v1', { where });
}

export const isGridStart = (category: string, action: string): boolean => category === CATEGORY && action === GRID_STARTED;
export const isGridFinish = (category: string, action: string): boolean => category === CATEGORY && action === GRID_FINISHED;

export function trackDayPlayed(analytics: AnalyticsPort, days: number): void {
  emit(analytics, 'day_played:v1', { days: days > 3 ? '4+' : days });
}

export function trackOfferViewed(analytics: AnalyticsPort, visitor: 'guest' | 'signed_in'): void {
  emit(analytics, 'offer_viewed:v1', { visitor });
}

export function trackCheckoutStarted(analytics: AnalyticsPort, cadence: BillingCadence): void {
  emit(analytics, 'checkout_started:v1', { cadence });
}

export function trackSubscribed(analytics: AnalyticsPort): void {
  emit(analytics, 'subscribed:v1', { tier: 'subscriber' });
}
