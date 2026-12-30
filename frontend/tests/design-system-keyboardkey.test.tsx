import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { KeyboardKey } from '@/design-system';
import { expectAxeClean } from '@/test/a11y';

describe('KeyboardKey', () => {
  it('renders a letter key and fires onPress on pointerdown (without stealing cell focus)', async () => {
    const onPress = vi.fn();
    const { container } = render(<KeyboardKey type="letter" label="A" onPress={onPress} />);
    fireEvent.pointerDown(screen.getByRole('button', { name: 'A' }), { button: 0 });
    expect(onPress).toHaveBeenCalledOnce();
    await expectAxeClean(container);
  });

  it('activates on Enter/Space for keyboard users', () => {
    const onPress = vi.fn();
    render(<KeyboardKey type="backspace" onPress={onPress} />);
    fireEvent.keyDown(screen.getByRole('button', { name: 'Effacer' }), { key: 'Enter' });
    expect(onPress).toHaveBeenCalledOnce();
  });

  describe('for a screen reader, which presses with a click alone', () => {
    const open = () => {
      const onPress = vi.fn();
      render(<KeyboardKey type="letter" label="E" onPress={onPress} />);
      return { onPress, key: screen.getByRole('button', { name: 'E' }) };
    };

    it('answers each click', () => {
      const { onPress, key } = open();
      fireEvent.click(key);
      fireEvent.click(key);
      expect(onPress).toHaveBeenCalledTimes(2);
    });

    it('answers once to a finger or a mouse, however long the key is held', () => {
      const { onPress, key } = open();
      const at = (time: number, type: string, Kind: typeof MouseEvent = PointerEvent) => {
        const event = new Kind(type, { bubbles: true, cancelable: true, button: 0 });
        Object.defineProperty(event, 'timeStamp', { value: time });
        fireEvent(key, event);
      };
      at(100, 'pointerdown');
      at(5000, 'pointerup');
      at(5300, 'click', MouseEvent);
      expect(onPress).toHaveBeenCalledOnce();
      // Slid off the key: that press has no click, the next one is a new press.
      at(6000, 'pointerdown');
      at(9000, 'click', MouseEvent);
      expect(onPress).toHaveBeenCalledTimes(3);
    });

    it('keeps the native click of Enter and Space from pressing again', () => {
      const { onPress, key } = open();
      expect(fireEvent.keyDown(key, { key: 'Enter' })).toBe(false);
      expect(fireEvent.keyDown(key, { key: ' ' })).toBe(false);
      expect(onPress).toHaveBeenCalledTimes(2);
    });
  });

  it('gives icon keys an accessible name (glyph is decorative)', () => {
    render(
      <>
        <KeyboardKey type="confirm" />
        <KeyboardKey type="backspace" />
      </>,
    );
    expect(screen.getByRole('button', { name: 'Valider' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Effacer' })).toBeTruthy();
  });
});
