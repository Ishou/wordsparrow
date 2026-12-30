import { act, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { useNotice } from '@/ui/play/useNotice';

function Page() {
  const { notice, say: tell } = useNotice();
  return <>{notice}<button type="button" onClick={() => tell('Encore')}>dire</button><button type="button" onClick={() => tell('Plus long', 4000)}>dire longtemps</button></>;
}

afterEach(() => vi.useRealTimers());

describe('a few words to the player', () => {
  it('are read out again when the same ones are said twice in a row', () => {
    render(<Page />);
    const tell = () => act(() => screen.getByRole('button', { name: 'dire' }).click());
    tell();
    const first = screen.getByText('Encore');
    tell();
    expect(screen.getByText('Encore')).not.toBe(first);
  });

  it('go away by themselves', () => {
    vi.useFakeTimers();
    render(<Page />);
    act(() => screen.getByRole('button', { name: 'dire' }).click());
    act(() => { vi.advanceTimersByTime(2200); });
    act(() => { vi.advanceTimersByTime(200); });
    expect(screen.getByRole('status')).toBeEmptyDOMElement();
  });

  it('stay longer when there is more to read', () => {
    vi.useFakeTimers();
    render(<Page />);
    act(() => screen.getByRole('button', { name: 'dire longtemps' }).click());
    act(() => { vi.advanceTimersByTime(3900); });
    expect(screen.getByText('Plus long')).toBeInTheDocument();
    act(() => { vi.advanceTimersByTime(100); });
    act(() => { vi.advanceTimersByTime(200); });
    expect(screen.getByRole('status')).toBeEmptyDOMElement();
  });
});
