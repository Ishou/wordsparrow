import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import type { Instant, PlayerId, Pseudonym, RaceStanding } from '@/domain/game';
import { expectAxeClean } from '@/test/a11y';
import { racersOf } from '@/ui/v2/multiplayer/raceModel';
import { RaceLanes, RaceTrack } from '@/ui/v2/multiplayer/RaceTrack';

const STARTED_AT = '2026-06-27T15:30:00Z';
const me = 'clea' as PlayerId;

const racer = (name: string, seat: number, percent: number, more: Partial<RaceStanding> = {}): RaceStanding =>
  ({ playerId: name.toLowerCase() as PlayerId, pseudonym: name as Pseudonym, seat, percent, rank: null, finishedAt: null, playing: true, ...more });
const clea = (percent: number) => racer('Clea', 1, percent);
const winner = racer('Mesange', 0, 100, { rank: 1, finishedAt: '2026-06-27T15:36:12Z' as Instant, playing: false });

const placesOf = (...standings: RaceStanding[]) => racersOf(standings, me).map(({ place }) => place);
const track = (won: boolean, ...standings: RaceStanding[]) => render(<RaceTrack racers={racersOf(standings, me)} won={won} />);
const lanes = (...standings: RaceStanding[]) => render(<RaceLanes racers={racersOf(standings, me)} startedAt={STARTED_AT} />);

describe('the places of a race', () => {
  it('go by the finish, then by the share of the grid found', () => {
    expect(placesOf(racer('Lea', 0, 58), clea(49), racer('Tom', 2, 12))).toEqual([1, 2, 3]);
    expect(placesOf(racer('Lea', 0, 58), clea(100), winner)).toEqual([3, 1, 2]);
  });

  it('are shared while two racers are level, and the next one counts both', () => {
    expect(placesOf(racer('Lea', 0, 58), clea(58), racer('Tom', 2, 12))).toEqual([1, 1, 3]);
  });

  it('never move a racer, who keeps the order of the seats', () => {
    expect(racersOf([racer('Tom', 2, 90), clea(10), racer('Lea', 0, 40)], me).map(({ seat }) => seat)).toEqual([0, 1, 2]);
  });
});

describe('a racer who gave up', () => {
  const gone = racer('Lea', 0, 71, { playing: false, gaveUp: true });

  it('has no place, and counts in nobody else’s', () => {
    expect(placesOf(gone, clea(49), racer('Tom', 2, 12))).toEqual([null, 1, 2]);
  });

  it('leaves the track, which says so', () => {
    const { container } = track(false, gone, clea(49));
    expect(screen.getByRole('img', { name: 'Lea : a abandonné ; Toi : place 1, 49\u00a0%' })).toBeInTheDocument();
    const [left, still] = container.querySelectorAll<HTMLElement>('[style*="z-index"]');
    expect(left!.className).toContain('op_0');
    expect(still!.className).not.toContain('op_0');
  });

  it('keeps a lane without a number nor a face, among lanes that do not move', async () => {
    const { container } = lanes(gone, clea(49));
    const [left, mine] = screen.getAllByRole('listitem');
    expect(left!.textContent).toBe('Lea : a abandonnéLeaa abandonné');
    expect(mine).toHaveTextContent('Toi : place 1');
    await expectAxeClean(container);
  });
});

describe('the track, on a phone', () => {
  it('is one picture whose name says where everybody is, and who is offline', async () => {
    const { container } = track(false, racer('Mesange', 0, 58, { playing: false }), clea(49));
    expect(screen.getByRole('img', { name: 'Mesange : place 1, 58\u00a0%, hors ligne ; Toi : place 2, 49\u00a0%' })).toBeInTheDocument();
    await expectAxeClean(container);
  });

  it('writes my place only, before my face once there is no room after it', () => {
    const { rerender } = track(false, racer('Lea', 0, 58), clea(49));
    const after = screen.getByText('2e').className;
    rerender(<RaceTrack racers={racersOf([racer('Lea', 0, 58), clea(81)], me)} won={false} />);
    expect(screen.getByText('en tête').className).not.toBe(after);
  });

  it('draws the racer ahead over the others, and keeps the finish until somebody has won', () => {
    const { container, rerender } = track(false, racer('Lea', 0, 58), clea(49), racer('Tom', 2, 60));
    const runners = [...container.querySelectorAll<HTMLElement>('[style*="z-index"]')];
    expect(runners.map(({ style }) => [style.transform, style.zIndex])).toEqual([['translateX(58%)', '1'], ['translateX(49%)', '0'], ['translateX(60%)', '2']]);
    expect(container.querySelector('svg')).not.toBeNull();
    rerender(<RaceTrack racers={racersOf([winner, clea(49)], me)} won />);
    expect(container.querySelector('svg')).toBeNull();
  });
});

describe('the lanes, on a computer', () => {
  it('say the same in words, with the time of a racer who has finished', async () => {
    const { container } = lanes(winner, clea(49), racer('Tom', 2, 12, { playing: false }));
    const [first, mine, away] = screen.getAllByRole('listitem');
    expect(first).toHaveTextContent('Mesange : place 1, 100 %');
    expect(first).toHaveTextContent('6 min 12');
    expect(mine).toHaveTextContent('Toi : place 2, 49 %');
    expect(mine).not.toHaveTextContent('hors ligne');
    expect(away).toHaveTextContent('Tom : place 3, 12 %, hors ligne');
    await expectAxeClean(container);
  });

  it('leaves the face of who has finished at the end of the lane, after their time', () => {
    lanes(winner, clea(49));
    const [face, mine] = screen.getAllByRole('listitem').map((lane) => lane.querySelector<HTMLElement>('[style*="translateX"]:last-child')!);
    expect(face!.style.transform).toBe('translateX(100%)');
    expect(face!.previousElementSibling).toHaveTextContent('6 min 12');
    expect(mine!.style.transform).toBe('translateX(49%)');
  });
});
