import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { InfoPopover } from '@/ui/components/primitives/InfoPopover';

describe('InfoPopover', () => {
  it('runs onActivate when the trigger is clicked (fine pointer)', () => {
    const onActivate = vi.fn();
    render(
      <InfoPopover info="Explication" onActivate={onActivate}>
        <button type="button">Vérifier</button>
      </InfoPopover>,
    );
    fireEvent.click(screen.getByRole('button', { name: 'Vérifier' }));
    expect(onActivate).toHaveBeenCalledTimes(1);
  });

  it('reveals the info text on focus', async () => {
    render(
      <InfoPopover info="Vérifie tes lettres" onActivate={() => {}}>
        <button type="button">Vérifier</button>
      </InfoPopover>,
    );
    const trigger = screen.getByRole('button', { name: 'Vérifier' });
    act(() => {
      trigger.focus();
      fireEvent.pointerMove(trigger);
    });
    await waitFor(() =>
      expect(screen.getByText('Vérifie tes lettres')).toBeInTheDocument(),
    );
  });

  it('describes the trigger via aria-describedby once open', async () => {
    render(
      <InfoPopover info="Vérifie tes lettres" onActivate={() => {}}>
        <button type="button">Vérifier</button>
      </InfoPopover>,
    );
    const trigger = screen.getByRole('button', { name: 'Vérifier' });
    act(() => {
      trigger.focus();
      fireEvent.pointerMove(trigger);
    });
    await waitFor(() => expect(trigger).toHaveAttribute('aria-describedby'));
  });

  it('when disabled: blocks onActivate, marks aria-disabled, and persistently exposes the reason', () => {
    const onActivate = vi.fn();
    render(
      <InfoPopover info="Connecte-toi pour vérifier" onActivate={onActivate} disabled>
        <button type="button">Vérifier</button>
      </InfoPopover>,
    );
    const trigger = screen.getByRole('button', { name: 'Vérifier' });
    expect(trigger).toHaveAttribute('aria-disabled', 'true');
    fireEvent.click(trigger);
    expect(onActivate).not.toHaveBeenCalled();
    // Reason is associated without opening the popover — required for touch/AT (no long-press).
    const descId = trigger.getAttribute('aria-describedby');
    expect(descId).toBeTruthy();
    expect(document.getElementById(descId as string)).toHaveTextContent(
      'Connecte-toi pour vérifier',
    );
  });

  it('does not add a persistent description when enabled', () => {
    render(
      <InfoPopover info="Vérifie tes lettres" onActivate={() => {}}>
        <button type="button">Vérifier</button>
      </InfoPopover>,
    );
    // Enabled: no persistent describedby — Ark still wires it on open/focus.
    expect(screen.getByRole('button', { name: 'Vérifier' })).not.toHaveAttribute(
      'aria-describedby',
    );
  });

  it('touch: suppresses native text selection / callout on the trigger', () => {
    const original = window.matchMedia;
    window.matchMedia = ((q: string) => ({
      matches: true, media: q, onchange: null,
      addEventListener: vi.fn(), removeEventListener: vi.fn(),
      addListener: vi.fn(), removeListener: vi.fn(), dispatchEvent: vi.fn(),
    })) as unknown as typeof window.matchMedia;
    try {
      render(
        <InfoPopover info="Explication" onActivate={() => {}}>
          <button type="button">Vérifier</button>
        </InfoPopover>,
      );
      const trigger = screen.getByRole('button', { name: 'Vérifier' });
      expect(trigger).toHaveStyle({ userSelect: 'none' });
    } finally {
      window.matchMedia = original;
    }
  });

  it('does not suppress text selection on a fine pointer', () => {
    render(
      <InfoPopover info="Explication" onActivate={() => {}}>
        <button type="button">Vérifier</button>
      </InfoPopover>,
    );
    expect(screen.getByRole('button', { name: 'Vérifier' })).not.toHaveStyle({
      userSelect: 'none',
    });
  });

  it('touch: describes the trigger via aria-describedby before and after long-press opens it', () => {
    const original = window.matchMedia;
    window.matchMedia = ((q: string) => ({
      matches: true, media: q, onchange: null,
      addEventListener: vi.fn(), removeEventListener: vi.fn(),
      addListener: vi.fn(), removeListener: vi.fn(), dispatchEvent: vi.fn(),
    })) as unknown as typeof window.matchMedia;
    vi.useFakeTimers();
    try {
      render(
        <InfoPopover info="Vérifie tes lettres" onActivate={() => {}} longPressMs={500}>
          <button type="button">Vérifier</button>
        </InfoPopover>,
      );
      const trigger = screen.getByRole('button', { name: 'Vérifier' });
      const descId = trigger.getAttribute('aria-describedby');
      expect(descId).toBeTruthy();
      // Content is mounted (hidden) before the popover opens, so the id resolves immediately.
      expect(document.getElementById(descId as string)).toBeInTheDocument();
      act(() => { fireEvent.pointerDown(trigger, { clientX: 0, clientY: 0 }); });
      act(() => { vi.advanceTimersByTime(500); });
      act(() => { fireEvent.pointerUp(trigger); });
      expect(trigger).toHaveAttribute('aria-describedby', descId as string);
      expect(document.getElementById(descId as string)).toHaveTextContent(
        'Vérifie tes lettres',
      );
    } finally {
      window.matchMedia = original;
      vi.useRealTimers();
    }
  });

  it('touch: a tap on a disabled button says why, except while its own work is pending', async () => {
    const original = window.matchMedia;
    window.matchMedia = ((q: string) => ({
      matches: true, media: q, onchange: null,
      addEventListener: vi.fn(), removeEventListener: vi.fn(),
      addListener: vi.fn(), removeListener: vi.fn(), dispatchEvent: vi.fn(),
    })) as unknown as typeof window.matchMedia;
    try {
      const button = (disabled: boolean) => (
        <InfoPopover info="Connecte-toi pour vérifier" onActivate={() => {}} disabled={disabled}>
          <button type="button">Vérifier</button>
        </InfoPopover>
      );
      const { rerender } = render(button(false));
      const trigger = screen.getByRole('button', { name: 'Vérifier' });
      const content = () => document.querySelector('[data-scope="popover"][data-part="content"]');
      fireEvent.click(trigger);
      rerender(button(true));
      fireEvent.click(trigger);
      expect(content()).toHaveAttribute('data-state', 'closed');
      rerender(button(false));
      rerender(button(true));
      fireEvent.click(trigger);
      await waitFor(() => expect(content()).toHaveAttribute('data-state', 'open'));
    } finally {
      window.matchMedia = original;
    }
  });

  it('touch: a long-press suppresses the tap, a short tap activates', () => {
    vi.useFakeTimers();
    const original = window.matchMedia;
    window.matchMedia = ((q: string) => ({
      matches: true, media: q, onchange: null,
      addEventListener: vi.fn(), removeEventListener: vi.fn(),
      addListener: vi.fn(), removeListener: vi.fn(), dispatchEvent: vi.fn(),
    })) as unknown as typeof window.matchMedia;
    try {
      const onActivate = vi.fn();
      render(
        <InfoPopover info="Explication" onActivate={onActivate} longPressMs={500}>
          <button type="button">Vérifier</button>
        </InfoPopover>,
      );
      const trigger = screen.getByRole('button', { name: 'Vérifier' });
      act(() => { fireEvent.pointerDown(trigger, { clientX: 0, clientY: 0 }); });
      act(() => { vi.advanceTimersByTime(500); });
      act(() => { fireEvent.pointerUp(trigger); fireEvent.click(trigger); });
      expect(onActivate).not.toHaveBeenCalled();          // long-press swallowed the tap
      act(() => {
        fireEvent.pointerDown(trigger, { clientX: 0, clientY: 0 });
        vi.advanceTimersByTime(100);
        fireEvent.pointerUp(trigger);
        fireEvent.click(trigger);
      });
      expect(onActivate).toHaveBeenCalledTimes(1);         // short tap activates
    } finally {
      window.matchMedia = original;
      vi.useRealTimers();
    }
  });
});
