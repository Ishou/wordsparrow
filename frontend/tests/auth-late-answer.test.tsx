import { act, fireEvent, render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it } from 'vitest';
import type { AuthClient, WhoAmIResult } from '@/application/auth';
import { AuthProvider, useAuth } from '@/ui/components/auth';

const CAMILLE: WhoAmIResult = { userId: '0190e3a4-7a2c-7c9e-8f1a-9b2d3e4f5a6b', displayName: 'Camille' };

interface Asked { answer(who: WhoAmIResult | null): void; fail(): void }

const JOUEUR: WhoAmIResult = { ...CAMILLE, displayName: 'Joueur' };

let asked: Asked[];
let renamed: () => void;
let remembered: (string | null)[];

const client = {
  whoami: () => new Promise<WhoAmIResult | null>((answer, reject) => { asked.push({ answer, fail: () => reject(new Error('offline')) }); }),
  updateMe: () => new Promise<void>((done) => { renamed = done; }),
} as Partial<AuthClient> as AuthClient;

function Who() {
  const { state, refresh } = useAuth();
  return (
    <>
      <p>{state.status === 'authed' ? state.whoami.displayName : state.status}</p>
      <button type="button" onClick={() => void refresh()}>ask</button>
      <button type="button" onClick={() => void refresh({ preserveStateOnFailure: true })}>ask quietly</button>
      <button type="button" onClick={() => void refresh({ sessionChanged: true })}>ask after a change</button>
    </>
  );
}

describe('answers of the server that come in another order than the questions', () => {
  beforeEach(() => {
    asked = [];
    remembered = [];
    render(
      <AuthProvider authClient={client} getPseudonym={() => 'Renard 423'} signInMemory={{ load: () => undefined, remember: (name) => { remembered.push(name); } }}>
        <Who />
      </AuthProvider>,
    );
  });

  it('keeps the player signed in when « guest », asked before, comes last', async () => {
    fireEvent.click(screen.getByText('ask'));
    await act(async () => asked[1]!.answer(CAMILLE));
    await act(async () => asked[0]!.answer(null));
    expect(screen.getByText('Camille')).toBeTruthy();
    expect(remembered).toEqual(['Camille']);
  });

  it('keeps the player signed out when their name, asked before, comes last', async () => {
    fireEvent.click(screen.getByText('ask'));
    await act(async () => asked[1]!.answer(null));
    await act(async () => asked[0]!.answer(CAMILLE));
    expect(screen.getByText('anon')).toBeTruthy();
    expect(remembered).toEqual([null]);
  });

  it('does not lose the player to a former question that fails last', async () => {
    fireEvent.click(screen.getByText('ask'));
    await act(async () => asked[1]!.answer(CAMILLE));
    await act(async () => asked[0]!.fail());
    expect(screen.getByText('Camille')).toBeTruthy();
  });

  it('still takes the former answer when the newer question failed without a word', async () => {
    fireEvent.click(screen.getByText('ask quietly'));
    await act(async () => asked[1]!.fail());
    await act(async () => asked[0]!.answer(CAMILLE));
    expect(screen.getByText('Camille')).toBeTruthy();
  });

  it('takes the former answer when the newer question failed: a failure says nothing of who is there', async () => {
    fireEvent.click(screen.getByText('ask'));
    await act(async () => asked[1]!.fail());
    expect(screen.getByText('anon')).toBeTruthy();
    await act(async () => asked[0]!.answer(CAMILLE));
    expect(screen.getByText('Camille')).toBeTruthy();
    expect(remembered).toEqual(['Camille']);
  });

  it('does not sign a player in again after a sign-out whose own question failed', async () => {
    await act(async () => asked[0]!.answer(CAMILLE));
    fireEvent.click(screen.getByText('ask'));
    fireEvent.click(screen.getByText('ask'));
    fireEvent.click(screen.getByText('ask after a change'));
    await act(async () => asked[1]!.fail());
    await act(async () => asked[3]!.fail());
    await act(async () => asked[2]!.answer(CAMILLE));
    expect(screen.getByText('anon')).toBeTruthy();
    expect(remembered).toEqual(['Camille']);
  });

  it('shows the name just carried over, though « Joueur », asked before, came in between', async () => {
    await act(async () => asked[0]!.answer(JOUEUR));
    fireEvent.click(screen.getByText('ask'));
    await act(async () => renamed());
    await act(async () => asked[1]!.answer(JOUEUR));
    await act(async () => asked[2]!.answer({ ...JOUEUR, displayName: 'Renard 423' }));
    expect(screen.getByText('Renard 423')).toBeTruthy();
  });
});
