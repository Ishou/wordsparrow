import { describe, expect, it } from 'vitest';
import { LOBBY_CODE_PATTERN, extractLobbyCode, normaliseLobbyCode } from '@/domain/game/lobbyCode';

describe('lobby code', () => {
  it('property: any string normalises to a value matching the open pattern', () => {
    // Boundary check: every char outside the alphabet must drop out
    // and the result must be at most 6 chars from the alphabet. We
    // run a few hundred random samples.
    const partialPattern = /^[A-HJKM-NP-Z2-9]{0,6}$/;
    const alphabet = '0123456789abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ-_./:!@#$';
    const rng = (n: number) => Math.floor(Math.random() * n);
    for (let i = 0; i < 200; i++) {
      const len = rng(40);
      let raw = '';
      for (let j = 0; j < len; j++) raw += alphabet[rng(alphabet.length)];
      const out = normaliseLobbyCode(raw);
      expect(out).toMatch(partialPattern);
      expect(out.length).toBeLessThanOrEqual(6);
    }
  });

  it('property: extractLobbyCode preserves bare codes through extraction', () => {
    // For any 6-char code in the Crockford alphabet, extractLobbyCode
    // is the identity (idempotent on canonical input).
    const alphabet = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
    const rng = (n: number) => Math.floor(Math.random() * n);
    for (let i = 0; i < 100; i++) {
      let code = '';
      for (let j = 0; j < 6; j++) code += alphabet[rng(alphabet.length)];
      expect(LOBBY_CODE_PATTERN.test(code)).toBe(true);
      expect(extractLobbyCode(code)).toBe(code);
    }
  });
});
