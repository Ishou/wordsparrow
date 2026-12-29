import { expect, it } from 'vitest';
import { handOver, takeOver } from '@/ui/authored/justMade';
import { entries, puzzle } from './fixtures/authoredSite';

it('is given once, and only for its own address', () => {
  handOver({ puzzle, entries });
  expect(takeOver('another')).toBeUndefined();
  handOver({ puzzle, entries });
  expect(takeOver('mine')).toEqual({ puzzle, entries });
  expect(takeOver('mine')).toBeUndefined();
});
