import { describe, it, expect } from 'vitest';

import { playerInitial } from '@/ui/lib/playerColor';

describe('playerInitial', () => {
  it('keeps an emoji whole', () => {
    expect(playerInitial('🦊 Renard')).toBe('🦊');
  });

  it('returns the uppercase first character', () => {
    expect(playerInitial('alice')).toBe('A');
    expect(playerInitial('Marc')).toBe('M');
  });

  it('strips combining diacritics', () => {
    expect(playerInitial('Élodie')).toBe('E');
    expect(playerInitial('Ñoño')).toBe('N');
    expect(playerInitial('Ärger')).toBe('A');
  });

  it('falls back to ? on empty input', () => {
    expect(playerInitial('')).toBe('?');
    expect(playerInitial('   ')).toBe('?');
  });

  it('uppercases idempotently', () => {
    expect(playerInitial('SOPHIE')).toBe('S');
  });
});
