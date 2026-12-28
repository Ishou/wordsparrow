import { act, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useWaited } from '@/ui/lib/useWaited';

const after = (ms: number) => act(() => { vi.advanceTimersByTime(ms); });

describe('useWaited', () => {
  beforeEach(() => { vi.useFakeTimers(); });
  afterEach(() => { vi.useRealTimers(); });

  const start = (waiting: boolean) => renderHook((now: boolean) => useWaited(now), { initialProps: waiting });

  it('is false for what was there at once', () => {
    const { result } = start(false);
    after(5_000);
    expect(result.current).toBe(false);
  });

  it('is false when the answer came before the placeholder could be seen', () => {
    const { result, rerender } = start(true);
    after(50);
    rerender(false);
    after(5_000);
    expect(result.current).toBe(false);
  });

  it('is false while the placeholder is still there', () => {
    const { result } = start(true);
    after(300);
    expect(result.current).toBe(false);
  });

  it('is true once what was waited for is there, and stays so', () => {
    const { result, rerender } = start(true);
    after(300);
    rerender(false);
    expect(result.current).toBe(true);
    after(5_000);
    expect(result.current).toBe(true);
  });
});
