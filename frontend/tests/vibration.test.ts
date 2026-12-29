import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { VibrationChoice } from '@/application/session/Vibration';
import { createVibration } from '@/infrastructure/session/localStorageVibration';

const vibrate = vi.fn();

function stubDevice(device: object) {
  vi.stubGlobal('navigator', { vibrate, maxTouchPoints: 5, ...device });
}

describe('vibration', () => {
  beforeEach(() => {
    localStorage.clear();
    vibrate.mockClear();
    stubDevice({});
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
    localStorage.clear();
  });

  it.each<[VibrationChoice, unknown[]]>([
    ['none', []],
    ['wins', [14, [14, 50, 14], [18, 70, 18, 70, 40]]],
    ['keys', [5, 14, [14, 50, 14], [18, 70, 18, 70, 40]]],
  ])('answers what the player chose: %s', (choice, felt) => {
    const vibration = createVibration()!;
    vibration.set(choice);
    (['key', 'word', 'words', 'grid'] as const).forEach((cue) => vibration.buzz(cue));
    expect(vibrate.mock.calls.map(([pattern]) => pattern as unknown)).toEqual(felt);
  });

  it('keeps the choice, and starts with the wins', () => {
    expect(createVibration()!.load()).toBe('wins');
    createVibration()!.set('keys');
    expect(createVibration()!.load()).toBe('keys');
    localStorage.setItem('wordsparrow.vibration', 'toujours');
    expect(createVibration()!.load()).toBe('wins');
  });

  it('works without storage', () => {
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => { throw new Error('disabled'); });
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => { throw new Error('disabled'); });
    expect(() => createVibration()!.set('none')).not.toThrow();
    expect(createVibration()!.load()).toBe('wins');
  });

  it('is not offered where nothing can vibrate', () => {
    stubDevice({ vibrate: undefined });
    expect(createVibration()).toBeUndefined();
    stubDevice({ maxTouchPoints: 0 });
    expect(createVibration()).toBeUndefined();
  });
});
