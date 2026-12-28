import { describe, expect, it } from 'vitest';
import { render, screen } from '@testing-library/react';
import { AssistCooldown, minutesLeft } from '@/ui/components/grid/AssistCooldown';
import { forgetAnimations, recordAnimations } from './fixtures/animations';

describe('AssistCooldown', () => {
  it('renders nothing when not visible', () => {
    render(
      <AssistCooldown
        visible={false}
        secondsRemaining={null}
        intervalSeconds={600}
        label="Dans 1 min"
        availableAnnouncement="Un indice est de nouveau disponible."
      />,
    );
    expect(screen.queryByTestId('assist-cooldown')).toBeNull();
  });

  it('renders the minutes left when visible', () => {
    render(
      <AssistCooldown
        visible
        secondsRemaining={600}
        intervalSeconds={600}
        label={`Dans ${minutesLeft(600)} min`}
        availableAnnouncement="Un indice est de nouveau disponible."
        progressAnnouncement="Régénération d’un indice en cours, 2 sur 3."
      />,
    );
    const cooldown = screen.getByTestId('assist-cooldown');
    expect(cooldown).toBeVisible();
    expect(cooldown).toHaveTextContent('Dans 10 min');
  });

  it('exposes a polite live region carrying the progress announcement, no ticking value', () => {
    render(
      <AssistCooldown
        visible
        secondsRemaining={600}
        intervalSeconds={600}
        label={`Dans ${minutesLeft(600)} min`}
        availableAnnouncement="Un indice est de nouveau disponible."
        progressAnnouncement="Régénération d’un indice en cours, 2 sur 3."
      />,
    );
    const status = screen.getByTestId('assist-cooldown-status');
    expect(status).toHaveAttribute('role', 'status');
    expect(status).toHaveAttribute('aria-live', 'polite');
    expect(status).toHaveTextContent('Régénération d’un indice en cours, 2 sur 3.');
    expect(status.textContent).not.toContain('10 min');
  });

  it('keeps the live region stable across ticks, and the text the same within a minute', () => {
    const { rerender } = render(
      <AssistCooldown
        visible
        secondsRemaining={600}
        intervalSeconds={600}
        label={`Dans ${minutesLeft(600)} min`}
        availableAnnouncement="Un indice est de nouveau disponible."
        progressAnnouncement="Régénération d’un indice en cours, 2 sur 3."
      />,
    );
    const statusBefore = screen.getByTestId('assist-cooldown-status').textContent;
    expect(screen.getByTestId('assist-cooldown')).toHaveTextContent('Dans 10 min');

    rerender(
      <AssistCooldown
        visible
        secondsRemaining={598}
        intervalSeconds={600}
        label={`Dans ${minutesLeft(598)} min`}
        availableAnnouncement="Un indice est de nouveau disponible."
        progressAnnouncement="Régénération d’un indice en cours, 2 sur 3."
      />,
    );

    expect(screen.getByTestId('assist-cooldown')).toHaveTextContent('Dans 10 min');
    expect(screen.getByTestId('assist-cooldown-status').textContent).toBe(statusBefore);
  });

  it('announces once when the cooldown reaches 0 (available)', () => {
    const { rerender } = render(
      <AssistCooldown
        visible
        secondsRemaining={2}
        intervalSeconds={600}
        label={`Dans ${minutesLeft(2)} min`}
        availableAnnouncement="Un indice est de nouveau disponible."
        progressAnnouncement="Régénération d’un indice en cours, 0 sur 3."
      />,
    );
    expect(screen.getByTestId('assist-cooldown-status')).toHaveTextContent(
      'Régénération d’un indice en cours, 0 sur 3.',
    );

    rerender(
      <AssistCooldown
        visible
        secondsRemaining={0}
        intervalSeconds={600}
        label={`Dans ${minutesLeft(0)} min`}
        availableAnnouncement="Un indice est de nouveau disponible."
        progressAnnouncement="Régénération d’un indice en cours, 0 sur 3."
      />,
    );
    expect(screen.getByTestId('assist-cooldown-status')).toHaveTextContent(
      'Un indice est de nouveau disponible.',
    );
    expect(screen.queryByText('Dans 1 min')).toBeNull();
  });

  it('verify usage: no progressAnnouncement stays silent while cooling, then announces availability', () => {
    const { rerender } = render(
      <AssistCooldown
        visible
        secondsRemaining={900}
        intervalSeconds={1800}
        label={`Dans ${minutesLeft(900)} min`}
        availableAnnouncement="Nouvelle vérification disponible."
      />,
    );
    expect(screen.getByTestId('assist-cooldown')).toHaveTextContent('Dans 15 min');
    expect(screen.getByTestId('assist-cooldown-status')).toHaveTextContent('');

    rerender(
      <AssistCooldown
        visible
        secondsRemaining={0}
        intervalSeconds={1800}
        label={`Dans ${minutesLeft(0)} min`}
        availableAnnouncement="Nouvelle vérification disponible."
      />,
    );
    expect(screen.getByTestId('assist-cooldown-status')).toHaveTextContent(
      'Nouvelle vérification disponible.',
    );
  });

  it('gains its petals one by one, only the new one growing', () => {
    const played = recordAnimations();
    try {
      const at = (seconds: number) => <AssistCooldown visible secondsRemaining={seconds} intervalSeconds={600} label="" availableAnnouncement="" />;
      const { container, rerender } = render(at(600));
      const petals = () => container.querySelectorAll('[data-petal]').length;
      expect(petals()).toBe(0);
      rerender(at(350));
      expect(petals()).toBe(2);
      expect(played).toHaveLength(1);
      rerender(at(349));
      expect(played).toHaveLength(1);
      rerender(at(101));
      expect(petals()).toBe(4);
      rerender(at(100));
      expect(petals()).toBe(5);
    } finally {
      forgetAnimations();
    }
  });
});
