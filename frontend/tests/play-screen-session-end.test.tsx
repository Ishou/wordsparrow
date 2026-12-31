import { act, fireEvent, screen, waitFor } from '@testing-library/react';
import { expect, it, vi } from 'vitest';
import { VerifyRequestError, type PuzzleSolver } from '@/application';
import { letters, openPast, press, sheet } from './fixtures/pastDaily';

const PLAYER = { userId: 'u', displayName: 'Mésange 12', capabilities: ['hint'] };

it.each([
  ['has ended', async () => null, 'Connecte-toi pour vérifier ta grille'],
  ['cannot be asked for', async () => { throw new Error('offline'); }, 'Tu n’es plus connecté'],
])('« Vérifier » refused, when the session %s: says so, keeps the letters, and offers to sign in', async (_when, afterwards, next) => {
  const whoami = vi.fn<() => Promise<object | null>>().mockResolvedValueOnce(PLAYER).mockImplementation(afterwards);
  const verify = vi.fn().mockRejectedValue(new VerifyRequestError('auth-required', null, 'HTTP 401'));
  await openPast({ whoami, date: undefined, dailySolutions: undefined, puzzleSolver: { verify } as unknown as PuzzleSolver });
  const button = await screen.findByRole('button', { name: 'Vérifier' });
  await waitFor(() => expect(button).toBeEnabled());
  const before = letters();
  fireEvent.click(button);
  expect(await sheet('Tu n’es plus connecté')).toHaveTextContent('avec tes lettres');
  expect(letters()).toEqual(before);
  press('Plus tard');
  await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
  await act(async () => {});
  press('Vérifier');
  expect(await sheet(next)).toBeInTheDocument();
});
