import { render } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { DefCell } from '@/design-system';
import { expectAxeClean } from '@/test/a11y';

describe('DefCell', () => {
  it('renders single and split clue cells', async () => {
    const { container, rerender } = render(<DefCell clues={['Petit oiseau']} />);
    expect(container.querySelector('[data-defcell="single"]')?.textContent).toContain('Petit oiseau');
    await expectAxeClean(container);
    rerender(<DefCell clues={['Sud', 'Oui']} />);
    const split = container.querySelector('[data-defcell="split"]');
    expect(split?.textContent).toContain('Sud');
    expect(split?.textContent).toContain('Oui');
    await expectAxeClean(container);
  });

  it('marks only the clue being answered', async () => {
    const { container } = render(<DefCell clues={['Arbre', 'Note']} activeClue={1} />);
    const marked = container.querySelectorAll('[data-current]');
    expect([...marked].map((part) => part.textContent)).toEqual(['Note']);
    await expectAxeClean(container);
  });

  it('tells the words of an author apart, waiting or found, and leaves the clue being answered as it is', async () => {
    const colours = (container: HTMLElement) => [...container.querySelector('[data-defcell]')!.children].map((part) => /bg(?:-c)?_(ws\.\S+)/.exec(part.className)?.[1]);
    const { container, rerender } = render(<DefCell clues={['Sud', 'Chien de Léa']} authorClues={[false, true]} />);
    expect(colours(container)).toEqual(['ws.clueSurface', 'ws.authorClue']);
    await expectAxeClean(container);
    rerender(<DefCell clues={['Sud', 'Chien de Léa']} authorClues={[false, true]} validated />);
    expect(colours(container)).toEqual(['ws.clueSurfaceDone', 'ws.authorClueDone']);
    rerender(<DefCell clues={['Sud', 'Chien de Léa']} authorClues={[false, true]} activeClue={1} />);
    expect(colours(container)).toEqual(['ws.clueSurface', 'ws.clueCurrent']);
  });

  it('turns a found clue into a flower, and back into words while it is in hand', async () => {
    const { container, rerender } = render(<DefCell clues={['Arbre', 'Note']} blooms />);
    const flower = () => container.querySelector('[data-blossom]');
    expect(flower()).toBeNull();
    rerender(<DefCell clues={['Arbre', 'Note']} blooms validated />);
    expect(flower()).not.toBeNull();
    expect(container.textContent).toBe('ArbreNote');
    await expectAxeClean(container);
    rerender(<DefCell clues={['Arbre', 'Note']} blooms validated activeClue={0} />);
    expect(flower()).toBeNull();
    rerender(<DefCell clues={['Arbre', 'Note']} blooms validated inHand />);
    expect(flower()).toBeNull();
    rerender(<DefCell clues={['Arbre', 'Note']} validated />);
    expect(flower()).toBeNull();
  });

  it('draws a cut word in two but names it whole', () => {
    const { container } = render(<DefCell clues={['Connaissance sommaire']} />);
    expect(container.querySelector('[data-lines]')).toHaveAttribute('data-lines', 'Connais-\nsance\nsommaire');
    expect(container.textContent).toBe('Connaissance sommaire');
  });

  it('announces a compound clue in its accessible name, and leaves plain clues alone', async () => {
    const { container, getByRole, queryByRole, rerender } = render(
      <DefCell clues={['Arc-en-ciel']} compoundClues={[true]} />,
    );
    expect(getByRole('group', { name: /arc-en-ciel.*mot composé.*trait d’union/i })).toBeInTheDocument();
    await expectAxeClean(container);

    rerender(<DefCell clues={['Arbre']} />);
    expect(queryByRole('group')).toBeNull();
    expect(container.querySelector('[data-defcell="single"]')?.textContent).toContain('Arbre');
  });

  it('folds the indication into only the compound half of a split cell', async () => {
    const { container, getByRole } = render(
      <DefCell clues={['Sud', 'Porte-clés']} compoundClues={[false, true]} />,
    );
    expect(getByRole('group', { name: /porte-clés.*mot composé/i })).toBeInTheDocument();
    const split = container.querySelector('[data-defcell="split"]');
    expect(split?.textContent).toContain('Sud');
    expect(split?.textContent).toContain('Porte-clés');
    await expectAxeClean(container);
  });
});
