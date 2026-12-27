import { describe, expect, it } from 'vitest';
import { inSentence, playTime, twoLineDate, waitTime } from '@/ui/home/homeText';

describe('durations', () => {
  it.each([[42, '42 s'], [872, '14 min 32'], [3_605, '1 h 00'], [7_440, '2 h 04']])('says %i seconds as %s', (seconds, text) => {
    expect(playTime(seconds)).toBe(text);
  });

  it.each([[5, '5 min'], [60, '1 h'], [230, '4 h']])('says a wait of %i minutes as %s', (minutes, text) => {
    expect(waitTime(minutes)).toBe(text);
  });
});

it('names the UTC day over two lines', () => {
  expect(twoLineDate('2026-12-27')).toBe('Dimanche\n27 décembre');
  expect(twoLineDate('2027-01-01')).toBe('Vendredi\n1er janvier');
});

it('lowers a day name inside a sentence and leaves a size alone', () => {
  expect(inSentence('Samedi 26')).toBe('samedi 26');
  expect(inSentence('11 × 11')).toBe('11 × 11');
});
