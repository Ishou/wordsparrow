import { ROOT_CONTEXT, TraceFlags, trace } from '@opentelemetry/api';
import { describe, expect, it, vi } from 'vitest';
import { createHttpBillingClient } from '@/infrastructure/api/billing/client';
import { createGridApiClient } from '@/infrastructure/api/grid/client';
import { sampledTraceparentPropagator } from '@/infrastructure/observability/otelTracer';

const PUZZLE_ID = '019f0000-0000-7000-8000-000000000001';
const TRACE_ID = '0af7651916cd43dd8448eb211c80319c';
const SPAN_ID = 'b7ad6b7169203331';

function recordingFetch() {
  return vi.fn<(request: Request) => Promise<Response>>(() => Promise.resolve(Response.json({})));
}

describe('cross-origin reads stay CORS-simple', () => {
  it('sends no custom header on a GET', async () => {
    const fetch = recordingFetch();
    await createGridApiClient({ baseUrl: 'https://api.test', fetch }).GET('/v1/puzzles/daily');

    const request = fetch.mock.calls[0][0];
    expect([...request.headers.keys()]).toEqual([]);
  });

  it('reads the subscription without a custom header, and cancels it with a correlation id', async () => {
    const fetch = recordingFetch();
    const billing = createHttpBillingClient({ baseUrl: 'https://billing.test', fetch });
    await billing.getSubscription();
    await billing.cancelSubscription();

    const [read, write] = fetch.mock.calls.map(([request]) => request);
    expect([...read.headers.keys()]).toEqual([]);
    expect(write.headers.get('X-Request-Id')).toMatch(/^[0-9a-f-]{36}$/);
  });

  it('still sends a correlation id on a POST', async () => {
    const fetch = recordingFetch();
    await createGridApiClient({ baseUrl: 'https://api.test', fetch }).POST(
      '/v1/puzzles/{puzzleId}/validate',
      { params: { path: { puzzleId: PUZZLE_ID } }, body: { filledCells: [] } },
    );

    expect(fetch.mock.calls[0][0].headers.get('X-Request-Id')).toMatch(/^[0-9a-f-]{36}$/);
  });
});

describe('sampledTraceparentPropagator', () => {
  function inject(traceFlags: TraceFlags): Record<string, string> {
    const carrier: Record<string, string> = {};
    const context = trace.setSpanContext(ROOT_CONTEXT, { traceId: TRACE_ID, spanId: SPAN_ID, traceFlags });
    sampledTraceparentPropagator.inject(context, carrier, {
      set: (target, key, value) => {
        target[key] = value;
      },
    });
    return carrier;
  }

  it('propagates a sampled trace', () => {
    expect(inject(TraceFlags.SAMPLED)).toEqual({ traceparent: `00-${TRACE_ID}-${SPAN_ID}-01` });
  });

  it('adds nothing for an unsampled trace', () => {
    expect(inject(TraceFlags.NONE)).toEqual({});
  });
});
