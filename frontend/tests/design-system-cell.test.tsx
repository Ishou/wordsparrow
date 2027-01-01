import { render } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { Cell } from '@/design-system';
import { expectAxeClean } from '@/test/a11y';

describe('Cell', () => {
  it('renders solved and active letters and never shows a letter when empty', async () => {
    const { container, rerender } = render(<Cell state="solved" letter="A" />);
    expect(container.querySelector('[data-cell-state="solved"]')?.textContent).toBe('A');
    await expectAxeClean(container);
    rerender(<Cell state="active" letter="R" />);
    expect(container.querySelector('[data-cell-state="active"]')?.textContent).toBe('R');
    await expectAxeClean(container);
    rerender(<Cell state="activeWord" letter="A" />);
    expect(container.querySelector('[data-cell-state="activeWord"]')?.textContent).toBe('A');
    await expectAxeClean(container);
    rerender(<Cell state="empty" letter="X" />);
    expect(container.querySelector('[data-cell-state="empty"]')?.textContent).toBe('');
    await expectAxeClean(container);
  });

  it('layers a selection outline only on a solved + selected cell', async () => {
    const { container, rerender } = render(<Cell state="solved" letter="A" selected />);
    const solved = container.querySelector('[data-cell-state="solved"]');
    expect(solved?.getAttribute('data-selected')).toBe('true');
    await expectAxeClean(container);

    // Gated on 'solved': active/word cells already carry the pink selection, so `selected` is inert there.
    rerender(<Cell state="active" letter="R" selected />);
    expect(container.querySelector('[data-cell-state="active"]')?.getAttribute('data-selected')).toBeNull();

    // Solved but not selected → no outline attribute.
    rerender(<Cell state="solved" letter="A" />);
    expect(container.querySelector('[data-cell-state="solved"]')?.getAttribute('data-selected')).toBeNull();
  });

  it.each([[false], [true]])('draws the cursor stronger on a found letter, whose colour it keeps (found in a shared game: %s)', (tinted) => {
    const { container, rerender } = render(<Cell state="solved" letter="A" selected tinted={tinted} />);
    const cell = container.querySelector('[data-cell-state="solved"]')!;
    const rest = new Set(cell.classList);
    rerender(<Cell state="solved" letter="A" selected inHand tinted={tinted} />);
    expect(cell).toHaveAttribute('data-in-hand', 'true');
    const changed = [...cell.classList].filter((c) => !rest.has(c) && c.startsWith('bx-sh'));
    expect(changed).toHaveLength(1);
    expect(changed[0]).toContain('inset_0_0_0_5.5px');
  });

  it('draws the line of a found letter around every letter of the word, and a thin one of its own around the one in hand', () => {
    const { container, rerender } = render(<Cell state="solved" letter="A" />);
    const cell = container.firstElementChild!;
    const lines = () => [...cell.classList].filter((c) => c.startsWith('bx-sh'));
    const edge = lines();
    rerender(<Cell state="solved" letter="A" selected />);
    const ring = lines();
    expect(ring).not.toEqual(edge);
    for (const wrong of [false, true]) {
      rerender(<Cell state="activeWord" letter="A" wrong={wrong} />);
      expect(lines()).toEqual(ring);
    }
    rerender(<Cell state="filled" letter="A" />);
    expect(lines()).toEqual(edge);
    rerender(<Cell state="active" letter="A" />);
    expect(lines().join()).toContain('inset_0_0_0_2px_token(colors.ws.cellActionEdge)');
  });

  it('draws an arrow for each answer that starts in the cell', async () => {
    const { container } = render(<Cell state="empty" arrows={['right', 'down']} />);
    expect([...container.querySelectorAll('[data-arrow]')].map((arrow) => arrow.getAttribute('data-arrow'))).toEqual(['right', 'down']);
    await expectAxeClean(container);
  });
});
