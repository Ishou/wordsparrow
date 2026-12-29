import { render } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { PlayerName } from '@/ui/player/PlayerCard';
import { PlayerPortrait } from '@/ui/player/PlayerPortrait';

describe('the portrait of the player', () => {
  it('is the first letter of the name, the same one as in a shared game', () => {
    const { container } = render(<PlayerPortrait name="élodie" size="bar" />);
    expect(container).toHaveTextContent(/^E$/);
  });

  it('is that letter on the card of the player too, left out of what a screen reader says', () => {
    const { container } = render(<PlayerName displayName="Mésange" subscriber level={1} />);
    expect(container.querySelector('[aria-hidden="true"]')).toHaveTextContent(/^M$/);
  });

  it('is a silhouette without an account', () => {
    const { container } = render(<PlayerPortrait size="card" />);
    expect(container.querySelector('svg')).toBeInTheDocument();
    expect(container).toHaveTextContent('');
  });
});
