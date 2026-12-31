import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { createMemoryHistory, createRootRoute, createRoute, createRouter, RouterProvider } from '@tanstack/react-router';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { expectAxeClean } from '@/test/a11y';
import { createAppRouter } from '@/ui/router';
import type { AppRouterContext } from '@/ui/routes/__root';
import { JoinScreen } from '@/ui/v2/multiplayer/JoinScreen';

function stubClipboard(readText?: () => Promise<string>) {
  vi.stubGlobal('navigator', Object.create(navigator, { clipboard: { value: readText && { readText } } }));
}

async function open(state?: { needsCode: boolean }) {
  const root = createRootRoute();
  const at = (path: string, component: () => React.ReactNode) => createRoute({ getParentRoute: () => root, path, component });
  const router = createRouter({
    routeTree: root.addChildren([at('/', () => null), at('/join', JoinScreen), at('/join/$code', () => null)]),
    history: createMemoryHistory({ initialEntries: ['/join'] }),
  });
  if (state) await router.navigate({ to: '/join', state, replace: true } as never);
  const view = render(<RouterProvider router={router as never} />);
  const field = await screen.findByRole<HTMLInputElement>('textbox', { name: 'Code de la partie' });
  const submit = screen.getByRole<HTMLButtonElement>('button', { name: 'Rejoindre la partie' });
  return { ...view, router, field, submit };
}

const type = (field: HTMLElement, value: string) => fireEvent.change(field, { target: { value } });
const paste = (field: HTMLElement, text: string) => fireEvent.paste(field, { clipboardData: { getData: () => text } });

afterEach(() => vi.unstubAllGlobals());

describe('JoinScreen', () => {
  it('unlocks the button at the sixth character, then opens the game', async () => {
    const { field, submit, router } = await open();
    type(field, 'k7pxa');
    expect(field.value).toBe('K7PXA');
    expect(submit.disabled).toBe(true);
    type(field, 'k7pxa2');
    expect(submit.disabled).toBe(false);
    fireEvent.click(submit);
    await waitFor(() => expect(router.state.location.pathname).toBe('/join/K7PXA2'));
  });

  it('says for good that a game opened without its code needs it', async () => {
    const { field, container } = await open({ needsCode: true });
    const words = 'Il faut le code de cette partie pour y entrer. Demande-le à l’hôte.';
    expect(screen.getByRole('alert')).toHaveTextContent(words);
    expect(screen.queryByText('Entre le code de la partie, ou colle le lien reçu.')).toBeNull();
    type(field, 'K7');
    expect(field).toHaveAccessibleDescription(words);
    await expectAxeClean(container);
  });

  it('shows the code in clear without looking like a password', async () => {
    const { field } = await open();
    expect(field.type).toBe('search');
    expect(field.autocomplete).toBe('off');
    expect(screen.getAllByRole('textbox')).toHaveLength(1);
  });

  it('accepts a whole link pasted over what was typed', async () => {
    const { field, submit } = await open();
    type(field, 'K7');
    paste(field, 'https://wordsparrow.io/join/A2B3C4');
    expect(field.value).toBe('A2B3C4');
    expect(submit.disabled).toBe(false);
  });

  it('accepts a link the keyboard inserts as plain input', async () => {
    const { field } = await open();
    type(field, 'K7');
    type(field, 'K7https://wordsparrow.io/join/A2B3C4');
    expect(field.value).toBe('A2B3C4');
  });

  it('announces a paste without a code, keeps the typed characters, and clears on typing', async () => {
    const { field } = await open();
    type(field, 'K7');
    paste(field, 'https://wordsparrow.io/lobby/7gQ2xK9p');
    expect(screen.getByRole('alert').textContent).toBe('Pas de code de partie dans ce texte.');
    expect(field.value).toBe('K7');
    expect(field.getAttribute('aria-invalid')).toBe('true');
    type(field, 'K7P');
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('explains a refused character and an early Enter', async () => {
    const { field } = await open();
    type(field, 'K0');
    expect(field.value).toBe('K');
    expect(screen.getByRole('alert').textContent).toBe('Un code n’a jamais 0, O, 1, I ni L.');
    fireEvent.keyDown(field, { key: 'Enter' });
    expect(screen.getByRole('alert').textContent).toBe('Le code fait 6 caractères.');
  });

  it('fills the code from the paste button', async () => {
    stubClipboard(() => Promise.resolve('https://wordsparrow.io/join/A2B3C4'));
    const { field } = await open();
    fireEvent.click(screen.getByRole('button', { name: 'Coller' }));
    await waitFor(() => expect(field.value).toBe('A2B3C4'));
    expect(screen.getByRole('status').textContent).toBe('Code collé');
  });

  it('points to the field when the browser refuses the clipboard', async () => {
    stubClipboard(() => Promise.reject(new DOMException('denied', 'NotAllowedError')));
    const { field } = await open();
    fireEvent.click(screen.getByRole('button', { name: 'Coller' }));
    expect((await screen.findByRole('alert')).textContent).toContain('dans les cases');
    expect(document.activeElement).toBe(field);
  });

  it('hides the paste button when the browser cannot read the clipboard', async () => {
    stubClipboard();
    await open();
    expect(screen.queryByRole('button', { name: 'Coller' })).toBeNull();
  });

  it('leads back home and is axe-clean, with and without an error', async () => {
    const { container, field } = await open();
    expect(screen.getByRole('link', { name: 'Retour' }).getAttribute('href')).toBe('/');
    await expectAxeClean(container);
    paste(field, 'rien');
    await expectAxeClean(container);
  });

  it('exists only with multiplayer', () => {
    const paths = (multiplayer: boolean) =>
      Object.values(createAppRouter({ context: {} as AppRouterContext, multiplayer, emailAuth: false }).routesById as Record<string, { fullPath?: string }>).map((r) => r.fullPath);
    expect(paths(true)).toContain('/join');
    expect(paths(false)).not.toContain('/join');
  });
});
