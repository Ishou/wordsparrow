import { fireEvent, render, screen, within } from '@testing-library/react';
import { RouterProvider, createMemoryHistory, createRootRoute, createRouter } from '@tanstack/react-router';
import type { ReactNode } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { PlayerSections } from '@/ui/home/HomeSections';
import { expectAxeClean } from '@/test/a11y';
import { skyText } from '@/ui/home/homeSkyText';
import type { StartedGrid } from '@/ui/home/homeModel';
import type { HomeModel } from '@/ui/home/useHomeModel';

const EVENING = new Date(2026, 11, 27, 20);
const daily = (num: number): StartedGrid => ({ kind: 'daily', date: `2026-12-${num}`, title: `Jour ${num}`, pct: 40 });
const missed = (num: number) => ({ date: `2026-12-${num}`, title: `Jour ${num}` });

const model = (over: Partial<HomeModel> = {}): HomeModel => ({
  todayIso: '2026-12-27', today: { status: 'none' }, retryToday: () => {}, week: [], started: [], received: [], catchUp: [],
  listsLoading: false, count: 'known', action: { kind: 'play' }, minutesUntilNextGrid: 185, isNewPlayer: false, ...over,
});

async function show(node: ReactNode) {
  const router = createRouter({ routeTree: createRootRoute({ component: () => <main>{node}</main> }), history: createMemoryHistory() });
  render(<RouterProvider router={router} />);
  return screen.findByRole('main');
}

describe('skyText', () => {
  it('tells a newcomer what the site is, without a greeting', async () => {
    const text = skyText(model({ isNewPlayer: true }), EVENING);
    expect(text).toMatchObject({ title: 'Une grille de mots\nfléchés par jour', lead: 'Gratuite, sans compte.' });
    expect(text.hello).toBeUndefined();
    await show(text.action);
    expect(screen.getByRole('link', { name: 'Jouer celle du jour' })).toHaveAttribute('href', '/play');
  });

  it('greets a player and names the day', () => {
    expect(skyText(model(), EVENING)).toMatchObject({ hello: 'Bonsoir', title: 'Dimanche\n27 décembre', chips: [] });
  });

  const done = { status: 'solved', seconds: 125 } as const;
  const none = { kind: 'none' } as const;
  it.each<[string, Partial<HomeModel>, string, string]>([
    ['a grid to play', {}, 'Jouer la grille du jour', '/play'],
    ['a started grid', { today: { status: 'started', pct: 40, seconds: null }, action: { kind: 'resume' } }, 'Reprendre ma grille', '/play'],
    ['another daily to finish', { today: done, action: { kind: 'finish-other', grid: daily(25) } }, 'Finir jour 25', '/play?date=2026-12-25'],
    ['a custom grid to finish', { today: done, action: { kind: 'finish-other', grid: { kind: 'custom', puzzleId: 'p1', title: '11 × 11', pct: 10 } } }, 'Finir 11 × 11', '/play?grille=p1'],
    ['a missed day', { today: done, action: none, catchUp: [missed(24)] }, 'Jouer jour 24', '/play?date=2026-12-24'],
    ['nothing left', { today: done, action: none }, 'Voir le calendrier', '/grilles'],
  ])('opens %s', async (_, over, name, href) => {
    await show(skyText(model(over), EVENING).action);
    expect(screen.getByRole('link', { name })).toHaveAttribute('href', href);
  });

  it('gives the time played and the wait once the day is done', () => {
    const chips = (seconds: number | null) => skyText(model({ today: { status: 'solved', seconds }, action: none }), EVENING).chips?.map(({ text }) => text);
    expect(chips(125)).toEqual(['2 min 05', 'Prochaine dans 3 h']);
    expect(chips(null)).toEqual(['Prochaine dans 3 h']);
  });

  it('says how far a started grid is, and the time already spent on it', () => {
    const chips = (seconds: number | null) => skyText(model({ today: { status: 'started', pct: 40, seconds }, action: { kind: 'resume' } }), EVENING).chips?.map(({ text }) => text);
    expect(chips(125)).toEqual(['40 %', '2 min 05']);
    expect(chips(null)).toEqual(['40 %']);
  });

  it('retries after a failed load', async () => {
    const retryToday = vi.fn();
    const text = skyText(model({ today: { status: 'error' }, action: none, retryToday }), EVENING);
    expect(text.title).toBe('Grille du jour\nindisponible');
    await show(text.action);
    fireEvent.click(screen.getByRole('button', { name: 'Réessayer' }));
    expect(retryToday).toHaveBeenCalledOnce();
  });

  it('says the daily grid is coming, in the button or beside another grid', async () => {
    const today = { status: 'unavailable' } as const;
    expect(skyText(model({ today, action: { kind: 'finish-other', grid: daily(25) } }), EVENING).chips).toHaveLength(1);
    const text = skyText(model({ today, action: none }), EVENING);
    expect(text.chips).toEqual([]);
    await show(text.action);
    expect(screen.getByRole('button', { name: 'Bientôt disponible' })).toBeDisabled();
  });
});

describe('PlayerSections', () => {
  const list = async (over: Partial<HomeModel>) => {
    const main = await show(<PlayerSections model={model(over)} />);
    const title = within(main).queryAllByRole('heading', { level: 2 }).map((heading) => heading.textContent);
    return { title, dates: [...main.querySelectorAll('li a')].flatMap((link) => /date=2026-12-(\d+)/.exec(link.getAttribute('href') ?? '')?.[1] ?? []) };
  };
  const started = [26, 25, 24, 23, 22, 21].map(daily);
  const catchUp = [26, 25, 24, 23, 22].map(missed);
  const solved = { status: 'solved', seconds: null } as const;
  const shape = () => document.querySelector('[data-resume]')?.getAttribute('data-resume') ?? 'none';

  it('lists the grids to finish and leads to all of them', async () => {
    expect(await list({ started })).toEqual({ title: ['Reprends', 'Cette semaine'], dates: ['26', '25', '24', '23', '22', '21'] });
    // Beside the title of the row on a phone, under the notebook on a computer.
    for (const link of screen.getAllByRole('link', { name: 'Voir les 6' })) expect(link).toHaveAttribute('href', '/grilles/en-cours');
  });

  it('counts the grid of the day among those of the full list once started', async () => {
    await list({ started, today: { status: 'started', pct: 40, seconds: null } });
    expect(screen.getAllByRole('link', { name: 'Voir les 7' })).not.toHaveLength(0);
  });

  it('does not repeat the grid the main button opens', async () => {
    expect((await list({ started, today: solved, action: { kind: 'finish-other', grid: started[0] } })).dates).toEqual(['25', '24', '23', '22', '21']);
  });

  it('keeps out of the way of the keyboard what only fills the drawing', async () => {
    const main = await show(<PlayerSections model={model({ started })} />);
    const hidden = [...main.querySelectorAll('[aria-hidden="true"] a')];
    expect(hidden.map((link) => link.getAttribute('tabindex'))).toEqual(['-1']);
    await expectAxeClean(main);
  });

  it('leads nowhere else when the only grid is shown', async () => {
    await list({ started: started.slice(0, 1) });
    expect(screen.queryByRole('link', { name: /Voir/ })).toBeNull();
    expect(shape()).toBe('beside');
  });

  it('offers missed days when nothing is started', async () => {
    expect(await list({ catchUp })).toEqual({ title: ['À rattraper', 'Cette semaine'], dates: ['26', '25', '24', '23', '22'] });
    expect(shape()).toBe('tall');
  });

  it('fills the places left with missed days, after what was started', async () => {
    expect(await list({ started: started.slice(0, 2), catchUp: catchUp.slice(2) })).toEqual({ title: ['Reprends', 'Cette semaine'], dates: ['26', '25', '24', '23', '22'] });
    expect(screen.getByRole('link', { name: 'Voir les 2' })).toHaveAttribute('href', '/grilles/en-cours');
  });

  it('offers a guest an account right after the week', async () => {
    const onSignIn = vi.fn();
    await show(<PlayerSections model={model({ started })} onSignIn={onSignIn} />);
    const account = screen.getByRole('button', { name: /^Garde tes grilles/ });
    expect(screen.getByRole('heading', { name: 'Cette semaine' }).compareDocumentPosition(account)).toBe(Node.DOCUMENT_POSITION_FOLLOWING);
    fireEvent.click(account);
    expect(onSignIn).toHaveBeenCalledOnce();
  });

  it('skips the missed day already offered once today is done', async () => {
    expect((await list({ catchUp, today: solved, action: { kind: 'none' } })).dates).toEqual(['25', '24', '23', '22']);
  });

  it('draws no empty list when there is nothing to finish or catch up on', async () => {
    expect((await list({})).title).toEqual(['Cette semaine']);
    expect(shape()).toBe('none');
  });
});
