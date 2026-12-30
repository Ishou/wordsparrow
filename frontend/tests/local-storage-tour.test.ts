import { expect, it } from 'vitest';
import { clearTourSeen } from '@/infrastructure/session/localStorageTour';

it('erases what the old guided tour left on the device', () => {
  window.localStorage.setItem('wordsparrow.tour.seen', 'true');
  clearTourSeen();
  expect(window.localStorage.getItem('wordsparrow.tour.seen')).toBeNull();
});
