import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { InvalidDisplayNameError } from '@/application/auth';
import { PseudonymCard } from '@/ui/player/PseudonymCard';

function edit(onSave: (pseudonym: string) => Promise<void>) {
  render(<PseudonymCard displayName="Mésange" subscriber={false} level={1} onSave={onSave} />);
  fireEvent.click(screen.getByRole('button', { name: 'Modifier le pseudo' }));
  return screen.getByRole('textbox', { name: 'Pseudo' });
}

describe('PseudonymCard', () => {
  it('saves a new name, trimmed, then gives the focus back to the pencil', async () => {
    const saved: string[] = [];
    const input = edit(async (pseudonym) => { saved.push(pseudonym); });
    expect(input).toHaveFocus();
    fireEvent.change(input, { target: { value: '  Merle ' } });
    fireEvent.click(screen.getByRole('button', { name: 'Enregistrer' }));
    await waitFor(() => expect(screen.getByRole('button', { name: 'Modifier le pseudo' })).toHaveFocus());
    expect(saved).toEqual(['Merle']);
  });

  it('says why a name is refused and keeps it to be corrected', async () => {
    const input = edit(() => Promise.reject(new InvalidDisplayNameError('refused')));
    fireEvent.change(input, { target: { value: 'M@@@' } });
    fireEvent.click(screen.getByRole('button', { name: 'Enregistrer' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Ce pseudo n’est pas valide.');
    expect(input).toHaveValue('M@@@');
    expect(input).toBeInvalid();
  });

  it('forgets the change on Escape', () => {
    const input = edit(() => Promise.reject(new Error('not called')));
    fireEvent.change(input, { target: { value: 'Merle' } });
    fireEvent.keyDown(input, { key: 'Escape' });
    expect(screen.getByRole('heading', { name: 'Mésange' })).toBeInTheDocument();
  });
});
