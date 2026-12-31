import { renderToStaticMarkup } from 'react-dom/server';
import { expect, it } from 'vitest';
import type { DayStatus } from '@/ui/home/homeModel';
import { PaperBranch } from '@/ui/paper-look/PaperBranch';
import { expectSoundDrawing } from './paper-drawing';

const WEEK: DayStatus[] = ['solved', 'none', 'helped', 'solved', 'started', 'none', 'solved'];

/** The status of each day of the branch, and the shape drawn for it. */
function daysOf(scene: 'phone' | 'computer', week: DayStatus[]) {
  const html = renderToStaticMarkup(<svg><PaperBranch scene={scene} week={week} /></svg>);
  return html.split('data-bloom="').slice(1).map((day) => [day.split('"')[0], /href="#p[^"]*?(petals|bud|swollen|half)"/.exec(day)![1]]);
}

it.each(['phone', 'computer'] as const)('opens one flower for each day played on a %s, oldest first', (scene) => {
  expect(daysOf(scene, WEEK)).toEqual([
    ['solved', 'petals'], ['none', 'bud'], ['helped', 'half'], ['solved', 'petals'], ['started', 'swollen'], ['none', 'bud'], ['solved', 'petals'],
  ]);
});

it('has seven buds before the week is known', () => {
  expect(daysOf('phone', [])).toEqual(Array.from({ length: 7 }, () => ['none', 'bud']));
});

it.each(['phone', 'computer'] as const)('draws the branch of a %s the same way twice on a page, out of the reach of a screen reader', async (scene) => {
  expect(await expectSoundDrawing(<PaperBranch scene={scene} week={WEEK} />)).toContain('<g aria-hidden="true">');
});
