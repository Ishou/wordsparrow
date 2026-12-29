import { fireEvent, screen, waitFor } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { open, PLAYER, refuse, summary } from './fixtures/authoredSite';

const button = (name: string) => screen.findByRole('button', { name });

describe('the list of the grids a player made', () => {
  it.each([['a guest', null], ['a session that ended', PLAYER]])('offers to sign in to %s', async (_who, player) => {
    await open('/mes-grilles', { list: refuse('signed-out') }, async () => player);
    fireEvent.click(await button('Se connecter'));
    expect(await screen.findByRole('dialog', { name: 'Connecte-toi pour voir tes grilles' })).toBeInTheDocument();
    expect(screen.queryByText('Aucune grille pour l’instant')).toBeNull();
    await waitFor(() => expect(document.title).toBe('Tes grilles | WordSparrow'));
  });

  it('asks again when the session could not be checked', async () => {
    await open('/mes-grilles', {}, vi.fn().mockRejectedValueOnce(new Error('offline')).mockResolvedValue(PLAYER), 'Camille');
    fireEvent.click(await button('Réessayer'));
    expect(await screen.findByRole('link', { name: /Ré/ })).toBeInTheDocument();
  });

  it('asks again when the list did not answer', async () => {
    await open('/mes-grilles', { list: vi.fn().mockImplementationOnce(refuse('failed')).mockResolvedValue([summary]) });
    fireEvent.click(await button('Réessayer'));
    expect(await screen.findByRole('link', { name: /Ré/ })).toBeInTheDocument();
  });
});
