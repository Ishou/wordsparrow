import { useState } from 'react';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { createMemoryHistory, createRootRoute, createRouter, RouterProvider } from '@tanstack/react-router';
import { describe, expect, it, vi } from 'vitest';
import { PlayHeader } from '@/ui/play/PlayHeader';
import { TimeLabel } from '@/ui/play/TimeLabel';
import { expectAxeClean } from '@/test/a11y';

async function open() {
  const soundStore = { load: () => true, set: vi.fn() };
  const onBack = vi.fn();
  const rootRoute = createRootRoute({
    component: () => (
      <main>
        <PlayHeader title="Dimanche 27" progress={52} time={<TimeLabel label="08:42" />} assist={<button type="button">Vérifier</button>} messages={<p role="status">Il reste des erreurs</p>} onBack={onBack} soundStore={soundStore} onReport={vi.fn()} />
        <input aria-label="Case" data-cell-kind="letter" />
      </main>
    ),
  });
  const { container } = render(<RouterProvider router={createRouter({ routeTree: rootRoute, history: createMemoryHistory() })} />);
  await screen.findByRole('heading', { level: 1, name: 'Dimanche 27' });
  return { soundStore, onBack, container };
}

describe('PlayHeader', () => {
  it('says which grid is open, how far it is and for how long, without links to other sections', async () => {
    const { onBack, container } = await open();
    expect(screen.getByRole('progressbar', { name: 'Avancement' })).toHaveAttribute('aria-valuenow', '52');
    expect(screen.getByRole('timer', { name: 'Temps 08:42' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Vérifier' })).toBeInTheDocument();
    expect(screen.getByRole('status')).toHaveTextContent('Il reste des erreurs');
    expect(screen.queryByRole('navigation')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Retour' }));
    expect(onBack).toHaveBeenCalledOnce();
    await expectAxeClean(container);
  });

  it('keeps sounds, the report and help in the menu, and gives the cell its cursor back', async () => {
    const { soundStore } = await open();
    const cell = screen.getByRole('textbox', { name: 'Case' });
    cell.focus();
    const button = screen.getByRole('button', { name: 'Options de la grille' });
    fireEvent.pointerDown(button);
    fireEvent.click(button);
    fireEvent.click(await screen.findByRole('switch', { name: 'Sons' }));
    await waitFor(() => expect(soundStore.set).toHaveBeenCalledWith(false));
    expect(screen.getByRole('link', { name: 'Comment on joue' })).toHaveAttribute('href', '/aide');
    expect(screen.getByRole('button', { name: /^Signaler/ })).toBeInTheDocument();
    fireEvent.keyDown(screen.getByRole('dialog', { name: 'Options de la grille' }), { key: 'Escape' });
    await waitFor(() => expect(cell).toHaveFocus());
  });
});

describe('PlayHeader of a shared game', () => {
  it('shows the players in place of the title and the help, and keeps the title for screen readers', async () => {
    const onInvite = vi.fn();
    const rootRoute = createRootRoute({ component: () => <main><PlayHeader title="Avec Léa" progress={52} time={<TimeLabel label="08:42" />} players={<ul aria-label="Joueurs"><li>Léa</li></ul>} assist={<button type="button">Vérifier</button>} onBack={vi.fn()} onInvite={onInvite} /></main> });
    render(<RouterProvider router={createRouter({ routeTree: rootRoute, history: createMemoryHistory() })} />);
    expect(await screen.findByRole('heading', { level: 1, name: 'Avec Léa' })).toBeInTheDocument();
    expect(screen.getByRole('list', { name: 'Joueurs' })).toBeInTheDocument();
    expect(screen.getByRole('progressbar', { name: 'Avancement' })).toHaveAttribute('aria-valuenow', '52');
    expect(screen.queryByRole('button', { name: 'Vérifier' })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Options de la grille' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Inviter' }));
    expect(onInvite).toHaveBeenCalledOnce();
  });

  it('has no bar in a race, and the result in place of the clock once it is won', async () => {
    const onResults = vi.fn();
    function Race() {
      const [won, setWon] = useState(false);
      return <main><PlayHeader title="Course" time={<TimeLabel label="08:42" />} players={<span role="img" aria-label="Piste" />} onResults={won ? onResults : undefined} onBack={vi.fn()} /><button type="button" onClick={() => setWon(true)}>Victoire</button></main>;
    }
    const rootRoute = createRootRoute({ component: Race });
    render(<RouterProvider router={createRouter({ routeTree: rootRoute, history: createMemoryHistory() })} />);
    expect(await screen.findByRole('timer')).toBeInTheDocument();
    expect(screen.queryByRole('progressbar')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Victoire' }));
    expect(screen.queryByRole('timer')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Voir le résultat' }));
    expect(onResults).toHaveBeenCalledOnce();
  });
});
