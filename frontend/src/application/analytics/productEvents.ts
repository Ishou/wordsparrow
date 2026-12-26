import type { BillingCadence } from '@/application/billing';
import type { AnalyticsPort } from './index';

// The one place that spells the `frontend:<event>:v<n>` names of docs/analytics/event-taxonomy.md.
const CATEGORY = 'frontend';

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
}

export function trackSoloGridStarted(analytics: AnalyticsPort, { width, height }: GridSize): void {
  emit(analytics, 'grid_started:v1', { gridSize: `${width}x${height}`, mode: 'solo' });
}

export function trackSoloGridFinished(analytics: AnalyticsPort, { width, height }: GridSize, seconds: number): void {
  emit(analytics, 'grid_finished:v1', { gridSize: `${width}x${height}`, mode: 'solo' }, seconds);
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
