import { render, screen } from '@testing-library/react';
import { expect, it } from 'vitest';
import { WordList } from '@/ui/authored/WordList';

it('says aloud which word found no place', () => {
  const entries = [{ word: 'Léa', clue: 'La fêtée' }, { word: 'Médor', clue: 'Chien de Léa' }];
  render(<WordList entries={entries} leftOut={entries.slice(1)} onChange={() => {}} onRemove={() => {}} />);
  expect(screen.getByRole('button', { name: 'Changer Médor, « Chien de Léa », sans place' })).toHaveTextContent('Sans place');
  expect(screen.getByRole('button', { name: 'Changer Léa, « La fêtée »' })).not.toHaveTextContent('Sans place');
});
