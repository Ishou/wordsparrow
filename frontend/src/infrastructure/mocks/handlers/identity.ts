// Shared identity-mock: `game.ts` and `survey.ts` both register this, so either can ship `whoami` without the other being enabled.

import { http, HttpResponse } from 'msw';

export const DEFAULT_WHOAMI = {
  userId: '0190e3a4-7a2c-7c9e-8f1a-bbbbbbbbbbbb',
  displayName: 'Moineau 1',
};

export const DEFAULT_ME = {
  id: DEFAULT_WHOAMI.userId,
  displayName: DEFAULT_WHOAMI.displayName,
  createdAt: '2026-05-01T10:00:00Z',
  providers: [] as string[],
};

export const identityHandlers = [
  http.get('*/v1/auth/whoami', () => HttpResponse.json(DEFAULT_WHOAMI)),
  http.get('*/v1/users/me', () => HttpResponse.json(DEFAULT_ME)),
];
