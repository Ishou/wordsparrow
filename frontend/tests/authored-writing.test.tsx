import { useRef, useState } from 'react';
import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { PairWriter, type Said } from '@/ui/authored/PairWriter';

function Writing() {
  const wordField = useRef<HTMLInputElement>(null);
  const [open, setOpen] = useState({ word: '', clue: '' });
  const [said, setSaid] = useState<Said>();
  return (
    <>
      <PairWriter open={open} problem={undefined} changing={false} wordField={wordField} said={said} onSay={setSaid} onWrite={(part) => setOpen({ ...open, ...part })} onAdd={() => {}} />
      <output data-testid="kept">{open.word}</output>
    </>
  );
}

function type(field: HTMLInputElement, value: string, at = value.length, isComposing = false) {
  Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(field, value);
  field.setSelectionRange(at, at);
  fireEvent.input(field, { isComposing });
}
const compose = (field: HTMLInputElement, value: string) => type(field, value, value.length, true);

describe('writing a word', () => {
  it('says nothing of an accent still being composed', () => {
    render(<Writing />);
    const word = screen.getByLabelText<HTMLInputElement>('Ton mot');
    type(word, 'No');
    fireEvent.compositionStart(word);
    compose(word, 'No¨');
    expect(word).toHaveValue('No¨');
    expect(screen.queryByText('Des lettres seulement.')).toBeNull();
    compose(word, 'Noë');
    fireEvent.compositionEnd(word);
    expect(word).toHaveValue('Noë');
    expect(screen.getByTestId('kept')).toHaveTextContent('Noë');
  });

  it('leaves out what was composed and cannot stand in a grid', () => {
    render(<Writing />);
    const word = screen.getByLabelText<HTMLInputElement>('Ton mot');
    fireEvent.compositionStart(word);
    compose(word, 'noel2');
    expect(screen.getByTestId('kept')).toHaveTextContent(/^noel$/);
    fireEvent.compositionEnd(word);
    expect(word).toHaveValue('noel');
    expect(screen.getByText('Pas de chiffre : écris-le en lettres.')).toBeInTheDocument();
  });

  it.each([['Ton mot', 'Li2corne', 'Licorne'], ['Sa définition', 'Li🐶corne', 'Licorne']])('keeps the caret in its place when a character is refused: %s', (name, typed, kept) => {
    render(<Writing />);
    const input = screen.getByLabelText<HTMLInputElement>(name);
    type(input, 'Licorne', 2);
    type(input, typed, typed.length - 5);
    expect(input).toHaveValue(kept);
    expect(input.selectionStart).toBe(2);
  });
});
