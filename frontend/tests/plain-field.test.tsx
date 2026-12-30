import { createRef } from 'react';
import { createEvent, fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { PairWriter } from '@/ui/authored/PairWriter';
import { GlossChipInput } from '@/ui/components/sondage/GlossChipInput';
import { SenseInput } from '@/ui/components/sondage/SenseInput';
import { PlainField } from '@/ui/page/PlainField';
import { PseudonymCard } from '@/ui/player/PseudonymCard';
import { JoinCodeField } from '@/ui/v2/multiplayer/JoinCodeField';

function expectPlain(field: HTMLElement, enterKeyHint: string) {
  expect(field).toHaveAttribute('type', 'search');
  expect(field).toHaveAttribute('enterkeyhint', enterKeyHint);
  expect(field).toHaveAttribute('data-1p-ignore');
}

// Chrome on Android offers passwords, cards and addresses above any one-line field but a search.
describe('fields of the player’s own words', () => {
  it('the pseudonym', () => {
    render(<PseudonymCard displayName="Mésange" subscriber={false} level={1} onSave={async () => {}} />);
    fireEvent.click(screen.getByRole('button'));
    const field = screen.getByRole('textbox', { name: 'Pseudo' });
    expectPlain(field, 'done');
    expect(field).toHaveAttribute('maxlength', '40');
  });

  it('the code to join', () => {
    render(<JoinCodeField value="" onChange={() => {}} onProblem={() => {}} hintId="hint" inputRef={null} />);
    expectPlain(screen.getByRole('textbox'), 'go');
  });

  it('the word and the clue of a grid being made', () => {
    render(<PairWriter open={{ word: '', clue: '' }} problem={undefined} changing={false} wordField={createRef()} onSay={() => {}} onWrite={() => {}} onAdd={() => {}} />);
    expectPlain(screen.getByRole('textbox', { name: 'Ton mot' }), 'next');
    expectPlain(screen.getByRole('textbox', { name: 'Sa définition' }), 'done');
  });

  it('the fields of the survey, which keep their role and their word suggestions', () => {
    render(<><SenseInput label="Sens" value="" onChange={() => {}} suggestions={[]} /><GlossChipInput ariaLabel="Mots-clés" value={[]} onChange={() => {}} suggestions={[]} /></>);
    for (const name of ['Sens', 'Mots-clés']) {
      const field = screen.getByRole('combobox', { name });
      expectPlain(field, 'done');
      expect(field).toHaveAttribute('autocomplete', 'on');
      expect(field).toHaveAttribute('inputmode', 'text');
    }
  });

  it('keeps Escape from emptying the field, and still tells it to the page', () => {
    const heard: string[] = [];
    render(<PlainField aria-label="Mot" onKeyDown={(event) => heard.push(event.key)} />);
    const field = screen.getByRole('textbox', { name: 'Mot' });
    const escape = createEvent.keyDown(field, { key: 'Escape' });
    const letter = createEvent.keyDown(field, { key: 'a' });
    fireEvent(field, escape);
    fireEvent(field, letter);
    expect([escape.defaultPrevented, letter.defaultPrevented]).toEqual([true, false]);
    expect(heard).toEqual(['Escape', 'a']);
  });
});
