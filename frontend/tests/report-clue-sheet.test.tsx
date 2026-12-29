import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import {
  RouterProvider,
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
} from '@tanstack/react-router';
import { useState, type ReactNode } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ReportClueSheet, type ReportClueSheetProps } from '@/ui/components/grid/ReportClueSheet';
import { Toast, ToastProvider } from '@/ui/components/primitives';
import type { SurveyClient } from '@/application/survey';
import { ReportRateLimitedError } from '@/application/survey';
import { expectAxeClean } from '@/test/a11y';

function stubClient(submit = vi.fn().mockResolvedValue({ reportId: 'r-1' })): SurveyClient {
  return { submitSignalement: submit } as unknown as SurveyClient;
}

function renderSheet(node: ReactNode) {
  const rootRoute = createRootRoute();
  const route = createRoute({
    getParentRoute: () => rootRoute,
    path: '/play',
    component: () => (
      <ToastProvider>
        {node}
        <Toast />
      </ToastProvider>
    ),
  });
  const confidentialite = createRoute({
    getParentRoute: () => rootRoute,
    path: '/confidentialite',
    component: () => <p>vie privée</p>,
  });
  const router = createRouter({
    routeTree: rootRoute.addChildren([route, confidentialite]),
    history: createMemoryHistory({ initialEntries: ['/play'] }),
  });
  return render(<RouterProvider router={router} />);
}

const baseProps = {
  surface: 'solo' as const,
  clueText: 'félin domestique',
};

function Opened(props: Omit<ReportClueSheetProps, 'open' | 'onOpenChange'>) {
  const [open, setOpen] = useState(true);
  return (
    <>
      <button type="button" onClick={() => setOpen(true)}>rouvrir</button>
      <ReportClueSheet {...props} open={open} onOpenChange={setOpen} />
    </>
  );
}

describe('ReportClueSheet', () => {
  beforeEach(() => localStorage.clear());

  it('lists the nine reasons, and submits the chosen reason + note', async () => {
    const submit = vi.fn().mockResolvedValue({ reportId: 'r-1' });
    renderSheet(<Opened {...baseProps} surveyClient={stubClient(submit)} puzzleId="p-1" />);

    await screen.findByRole('dialog');

    expect(screen.getByRole('dialog')).toHaveAttribute('aria-modal', 'true');
    expect(screen.getAllByRole('radio')).toHaveLength(9);

    fireEvent.click(screen.getByRole('radio', { name: 'La définition ne colle pas au mot' }));
    fireEvent.change(screen.getByLabelText('Note (facultatif)'), { target: { value: 'contre-sens' } });
    fireEvent.click(screen.getByRole('button', { name: 'Envoyer' }));

    await waitFor(() => expect(submit).toHaveBeenCalledTimes(1));
    expect(submit).toHaveBeenCalledWith({
      clueText: 'félin domestique',
      reason: 'erreur_sens',
      surface: 'solo',
      note: 'contre-sens',
      puzzleId: 'p-1',
    });
    expect(submit.mock.calls[0][0]).not.toHaveProperty('wordText');
    await waitFor(() => expect(screen.getByTestId('toast')).toHaveTextContent('Merci, c’est signalé'));
  });

  it('says in the sheet why it could not be sent when the client throws ReportRateLimitedError', async () => {
    const submit = vi.fn().mockRejectedValue(new ReportRateLimitedError());
    renderSheet(<Opened {...baseProps} surveyClient={stubClient(submit)} />);
    await screen.findByRole('dialog');
    fireEvent.click(screen.getByRole('radio', { name: 'Trop facile' }));
    fireEvent.click(screen.getByRole('button', { name: 'Envoyer' }));

    expect(await screen.findByRole('alert')).toHaveTextContent(/Tu as signalé trop de fois/);
    expect(screen.getByRole('button', { name: 'Envoyer' })).toBeEnabled();
  });

  it('keeps submit disabled until a reason is chosen', async () => {
    renderSheet(<Opened {...baseProps} surveyClient={stubClient()} />);
    await screen.findByRole('dialog');
    expect(screen.getByRole('button', { name: 'Envoyer' })).toBeDisabled();
    fireEvent.click(screen.getByRole('radio', { name: 'Trop facile' }));
    expect(screen.getByRole('button', { name: 'Envoyer' })).toBeEnabled();
  });

  it('never sends wordText — the server resolves the answer word (ADR-0111)', async () => {
    const submit = vi.fn().mockResolvedValue({ reportId: 'r-1' });
    renderSheet(<Opened {...baseProps} surveyClient={stubClient(submit)} puzzleId="p-2" />);
    await screen.findByRole('dialog');
    fireEvent.click(screen.getByRole('radio', { name: 'La définition est choquante' }));
    expect(screen.getByRole('button', { name: 'Envoyer' })).toBeEnabled();
    fireEvent.click(screen.getByRole('button', { name: 'Envoyer' }));

    await waitFor(() => expect(submit).toHaveBeenCalledTimes(1));
    expect(submit).toHaveBeenCalledWith({
      clueText: 'félin domestique',
      reason: 'definition_offensante',
      surface: 'solo',
      note: undefined,
      puzzleId: 'p-2',
    });
    expect(submit.mock.calls[0][0]).not.toHaveProperty('wordText');
  });

  it('forgets a cancelled note, so that it cannot go out with another clue', async () => {
    renderSheet(<Opened {...baseProps} surveyClient={stubClient()} />);
    const dialog = await screen.findByRole('dialog');
    fireEvent.change(screen.getByRole('textbox'), { target: { value: 'faute' } });
    fireEvent.click(screen.getByRole('button', { name: 'Annuler' }));
    await waitFor(() => expect(dialog).not.toBeVisible());

    fireEvent.click(screen.getByRole('button', { name: 'rouvrir' }));
    await screen.findByRole('dialog');
    expect(screen.getByRole('textbox')).toHaveValue('');
  });

  it('stays open while the report is on its way', async () => {
    renderSheet(<Opened {...baseProps} surveyClient={stubClient(vi.fn(() => new Promise(() => {})))} />);
    const dialog = await screen.findByRole('dialog');
    fireEvent.click(screen.getByRole('radio', { name: 'Trop facile' }));
    fireEvent.click(screen.getByRole('button', { name: 'Envoyer' }));
    fireEvent.keyDown(dialog, { key: 'Escape' });
    expect(screen.getByRole('button', { name: 'Annuler' })).toBeDisabled();
    expect(dialog).toBeVisible();
  });

  it('links to the privacy page from the point-of-collection notice', async () => {
    renderSheet(<Opened {...baseProps} surveyClient={stubClient()} />);
    await screen.findByRole('dialog');
    expect(screen.getByRole('link', { name: 'en savoir plus' })).toHaveAttribute('href', '/confidentialite');
  });

  it('has no critical/serious axe violations while open', async () => {
    renderSheet(<Opened {...baseProps} surveyClient={stubClient()} />);
    await screen.findByRole('dialog');
    await expectAxeClean(screen.getByRole('dialog'));
  });
});
