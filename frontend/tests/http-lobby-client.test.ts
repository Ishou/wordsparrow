import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { http, HttpResponse } from 'msw';
import { setupServer } from 'msw/node';

import { LobbyClientError } from '@/application/game';
import { createHttpLobbyClient } from '@/infrastructure';
import type { components } from '@/infrastructure/api/game/types';
import type { LobbyId, Pseudonym, SessionId } from '@/domain/game';

// MSW-driven contract test for the HTTP `LobbyClient` adapter. Same
// pattern as `msw-handlers.test.ts`: spin up an in-process server, reset
// handlers between tests, close on teardown. External boundary (the
// network) is mocked per ADR-0001; everything from `openapi-fetch` down
// runs the real implementation.

type WireLobby = components['schemas']['Lobby'];
type WireProblem = components['schemas']['Problem'];

const BASE_URL = 'https://game.test';
const sessionId = '0190e3a4-7a2c-7c9e-8f1a-9b2d3e4f5a6b' as SessionId;
const pseudonym = 'Joueur 1234' as Pseudonym;
const lobbyId = '7gQ2xK9p' as LobbyId;

const lobbyFixture: WireLobby = {
  id: '7gQ2xK9p',
  ownerSessionId: sessionId,
  players: [{ playerId: sessionId, sessionId, pseudonym, joinedAt: '2026-05-02T15:30:00Z' }],
  state: 'WAITING',
  gridConfig: { width: 7, height: 7 },
  game: null,
  code: 'A2B3C4',
  ownerless: false,
  mode: 'RACE',
};

const problemBody = (status: number, detail: string, type: string): WireProblem => ({
  type, title: 'Problem', status, detail,
});

const respondProblem = (status: number, body: WireProblem) =>
  HttpResponse.json(body, { status, headers: { 'content-type': 'application/problem+json' } });

const server = setupServer();
beforeAll(() => server.listen({ onUnhandledRequest: 'error' }));
afterEach(() => server.resetHandlers());
afterAll(() => server.close());

const SESSION_SECRET = 'a'.repeat(64);
const makeClient = () => createHttpLobbyClient({ baseUrl: BASE_URL, getSessionSecret: () => SESSION_SECRET });

const expectError = async (
  promise: Promise<unknown>,
  expected: { kind: LobbyClientError['kind']; status: number | null; messageMatch?: RegExp; type?: string },
) => {
  await expect(promise).rejects.toBeInstanceOf(LobbyClientError);
  const err = (await promise.catch((e) => e)) as LobbyClientError;
  expect(err.kind).toBe(expected.kind);
  expect(err.status).toBe(expected.status);
  if (expected.messageMatch) expect(err.message).toMatch(expected.messageMatch);
  if (expected.type) expect(err.problem?.type).toBe(expected.type);
};

describe('HttpLobbyClient.createLobby', () => {
  it('rejects when no answer ever comes', async () => {
    server.use(http.post(`${BASE_URL}/v1/lobbies`, () => new Promise<never>(() => {})));
    const real = AbortSignal.timeout.bind(AbortSignal);
    const timeout = vi.spyOn(AbortSignal, 'timeout').mockImplementation(() => real(30));
    await expectError(makeClient().createLobby({ ownerSessionId: sessionId, ownerPseudonym: pseudonym }), { kind: 'upstream-unavailable', status: null });
    expect(timeout).toHaveBeenCalledExactlyOnceWith(10_000);
    timeout.mockRestore();
  });

  it('POSTs the request body and maps the 201 response to a domain Lobby', async () => {
    let receivedBody: unknown;
    server.use(
      http.post(`${BASE_URL}/v1/lobbies`, async ({ request }) => {
        receivedBody = await request.json();
        return HttpResponse.json(lobbyFixture, {
          status: 201, headers: { Location: `/v1/lobbies/${lobbyFixture.id}` },
        });
      }),
    );

    const lobby = await makeClient().createLobby({ ownerSessionId: sessionId, ownerPseudonym: pseudonym });

    expect(receivedBody).toEqual({ ownerSessionId: sessionId, ownerPseudonym: pseudonym });
    // `createLobby` carries the server-issued `id` — the home-route
    // button reads it to navigate. `getLobby` still drops `id` because
    // the route already knows it from the URL.
    expect(lobby).toEqual({
      id: lobbyFixture.id,
      players: lobbyFixture.players,
      ownerSessionId: lobbyFixture.ownerSessionId,
      state: lobbyFixture.state,
      mode: lobbyFixture.mode,
      gridConfig: lobbyFixture.gridConfig,
      game: lobbyFixture.game,
      code: lobbyFixture.code,
    });
  });

  it('lifts a 400 problem-details body into LobbyClientError(kind: validation)', async () => {
    const problem = problemBody(400, 'ownerPseudonym must not be blank',
      'https://bliss.example/errors/invalid-lobby-create-request');
    server.use(http.post(`${BASE_URL}/v1/lobbies`, () => respondProblem(400, problem)));

    await expectError(
      makeClient().createLobby({ ownerSessionId: sessionId, ownerPseudonym: pseudonym }),
      { kind: 'validation', status: 400, messageMatch: /ownerPseudonym must not be blank/, type: problem.type },
    );
  });

  it('lifts a 401 problem-details body into LobbyClientError(kind: unauthorized) — guest hosting (ADR-0083)', async () => {
    const problem = problemBody(401, 'Sign in to host a game',
      'https://bliss.example/errors/hosting-requires-auth');
    server.use(http.post(`${BASE_URL}/v1/lobbies`, () => respondProblem(401, problem)));

    await expectError(
      makeClient().createLobby({ ownerSessionId: sessionId, ownerPseudonym: pseudonym }),
      { kind: 'unauthorized', status: 401, messageMatch: /Sign in to host a game/, type: problem.type },
    );
  });

  it('treats a non-RFC-7807 response (e.g., a wrong service occupying the port) as upstream-unavailable', async () => {
    // Mimics the local-dev failure mode: something is bound to
    // localhost:8081 but it isn't game-api — a gunicorn HTML 404
    // sitting where the Bliss service should be. The bare HTTP body
    // doesn't carry `type` / `title` / `status`, so the adapter must
    // surface it as `upstream-unavailable` rather than `not-found`
    // (which would render "Une erreur est survenue" instead of the
    // correct "Service indisponible").
    server.use(
      http.post(`${BASE_URL}/v1/lobbies`, () =>
        new HttpResponse('<html>404 Not Found</html>', {
          status: 404,
          headers: { 'content-type': 'text/html; charset=utf-8' },
        }),
      ),
    );

    await expectError(
      makeClient().createLobby({ ownerSessionId: sessionId, ownerPseudonym: pseudonym }),
      { kind: 'upstream-unavailable', status: 404 },
    );
  });
});

describe('HttpLobbyClient.getLobby', () => {
  it('GETs the lobby and maps the 200 response to a domain Lobby', async () => {
    let calledUrl: string | null = null;
    server.use(
      http.get(`${BASE_URL}/v1/lobbies/:lobbyId`, ({ request }) => {
        calledUrl = request.url;
        return HttpResponse.json(lobbyFixture);
      }),
    );

    const lobby = await makeClient().getLobby(lobbyId);

    expect(calledUrl).toBe(`${BASE_URL}/v1/lobbies/${lobbyId}`);
    expect(lobby.ownerSessionId).toBe(sessionId);
    expect(lobby.state).toBe('WAITING');
    expect(lobby.players).toHaveLength(1);
  });

  it('lifts a 404 problem-details body into LobbyClientError(kind: not-found)', async () => {
    const problem = problemBody(404, `No lobby with id ${lobbyId}`,
      'https://bliss.example/errors/lobby-not-found');
    server.use(http.get(`${BASE_URL}/v1/lobbies/:lobbyId`, () => respondProblem(404, problem)));

    await expectError(makeClient().getLobby(lobbyId),
      { kind: 'not-found', status: 404, type: problem.type });
  });

  it('lifts a 5xx problem-details body into LobbyClientError(kind: transient)', async () => {
    const problem = problemBody(503, 'Lobby store unavailable',
      'https://bliss.example/errors/internal');
    server.use(http.get(`${BASE_URL}/v1/lobbies/:lobbyId`, () => respondProblem(503, problem)));

    await expectError(makeClient().getLobby(lobbyId),
      { kind: 'transient', status: 503, messageMatch: /Lobby store unavailable/ });
  });

  it('lifts a network failure (resolver throws) into LobbyClientError(kind: upstream-unavailable)', async () => {
    server.use(http.get(`${BASE_URL}/v1/lobbies/:lobbyId`, () => HttpResponse.error()));

    await expectError(makeClient().getLobby(lobbyId),
      { kind: 'upstream-unavailable', status: null });
  });
});

describe('HttpLobbyClient.relinquishOwnership', () => {
  it('DELETEs the ownership subresource and maps the 200 body to a domain Lobby (ownerless)', async () => {
    let method: string | null = null;
    let calledUrl: string | null = null;
    server.use(
      http.delete(`${BASE_URL}/v1/lobbies/:lobbyId/ownership`, ({ request }) => {
        method = request.method;
        calledUrl = request.url;
        return HttpResponse.json({ ...lobbyFixture, ownerless: true });
      }),
    );

    const relinquished = await makeClient().relinquishOwnership(lobbyId);

    expect(method).toBe('DELETE');
    expect(calledUrl).toBe(`${BASE_URL}/v1/lobbies/${lobbyId}/ownership`);
    expect(relinquished.ownerless).toBe(true);
  });

  it('rejects when no answer ever comes', async () => {
    server.use(http.delete(`${BASE_URL}/v1/lobbies/:lobbyId/ownership`, () => new Promise<never>(() => {})));
    const real = AbortSignal.timeout.bind(AbortSignal);
    const timeout = vi.spyOn(AbortSignal, 'timeout').mockImplementation(() => real(30));
    await expectError(makeClient().relinquishOwnership(lobbyId), { kind: 'upstream-unavailable', status: null });
    expect(timeout).toHaveBeenCalledExactlyOnceWith(10_000);
    timeout.mockRestore();
  });

  it('lifts a 403 (not the owner) into LobbyClientError(kind: validation)', async () => {
    const problem = problemBody(403, 'Only the owner may relinquish',
      'https://bliss.example/errors/lobby-relinquish-forbidden');
    server.use(
      http.delete(`${BASE_URL}/v1/lobbies/:lobbyId/ownership`, () => respondProblem(403, problem)),
    );

    await expectError(makeClient().relinquishOwnership(lobbyId),
      { kind: 'validation', status: 403, type: problem.type });
  });
});

describe('HttpLobbyClient.leaveLobby', () => {
  it('DELETEs the membership subresource and resolves on 204 (no body)', async () => {
    let method: string | null = null;
    let calledUrl: string | null = null;
    server.use(
      http.delete(`${BASE_URL}/v1/lobbies/:lobbyId/membership`, ({ request }) => {
        method = request.method;
        calledUrl = request.url;
        return new HttpResponse(null, { status: 204 });
      }),
    );

    await expect(makeClient().leaveLobby(lobbyId)).resolves.toBeUndefined();

    expect(method).toBe('DELETE');
    expect(calledUrl).toBe(`${BASE_URL}/v1/lobbies/${lobbyId}/membership`);
  });

  it('lifts a 403 (no seat to leave) into LobbyClientError(kind: validation)', async () => {
    const problem = problemBody(403, 'No seat in this lobby',
      'https://bliss.example/errors/lobby-membership-forbidden');
    server.use(
      http.delete(`${BASE_URL}/v1/lobbies/:lobbyId/membership`, () => respondProblem(403, problem)),
    );

    await expectError(makeClient().leaveLobby(lobbyId),
      { kind: 'validation', status: 403, type: problem.type });
  });

  it('lifts a 401 (missing/invalid session) into LobbyClientError(kind: unauthorized)', async () => {
    const problem = problemBody(401, 'Session required',
      'https://bliss.example/errors/auth-required');
    server.use(
      http.delete(`${BASE_URL}/v1/lobbies/:lobbyId/membership`, () => respondProblem(401, problem)),
    );

    await expectError(makeClient().leaveLobby(lobbyId),
      { kind: 'unauthorized', status: 401, type: problem.type });
  });
});

describe('HttpLobbyClient.leaveLobby, for a guest', () => {
  const ROUTE = `${BASE_URL}/v1/sessions/:sessionId/lobbies/:lobbyId`;

  it('names the seat by the session and proves it with the secret', async () => {
    const asked: unknown[] = [];
    server.use(http.delete(ROUTE, ({ params, request }) => {
      asked.push(params, request.headers.get('X-Session-Secret'), new URL(request.url).search);
      return new HttpResponse(null, { status: 204 });
    }));
    await expect(makeClient().leaveLobby(lobbyId, sessionId)).resolves.toBeUndefined();
    expect(asked).toEqual([{ sessionId, lobbyId }, SESSION_SECRET, '']);
  });

  it('rejects when refused', async () => {
    const problem = problemBody(403, 'Secret mismatch', 'https://bliss.example/errors/session-secret-mismatch');
    server.use(http.delete(ROUTE, () => respondProblem(403, problem)));
    await expectError(makeClient().leaveLobby(lobbyId, sessionId), { kind: 'validation', status: 403, type: problem.type });
  });

  it('rejects when the network is cut', async () => {
    server.use(http.delete(ROUTE, () => HttpResponse.error()));
    await expectError(makeClient().leaveLobby(lobbyId, sessionId), { kind: 'upstream-unavailable', status: null });
  });

  it.each([
    ['a guest', ROUTE, () => makeClient().leaveLobby(lobbyId, sessionId)],
    ['a signed-in player', `${BASE_URL}/v1/lobbies/:lobbyId/membership`, () => makeClient().leaveLobby(lobbyId)],
  ])('rejects when no answer ever comes, for %s', async (_who, route, leave) => {
    server.use(http.delete(route, () => new Promise<never>(() => {})));
    const real = AbortSignal.timeout.bind(AbortSignal);
    const timeout = vi.spyOn(AbortSignal, 'timeout').mockImplementation(() => real(30));
    await expectError(leave(), { kind: 'upstream-unavailable', status: null });
    expect(timeout).toHaveBeenCalledExactlyOnceWith(10_000);
    timeout.mockRestore();
  });
});

describe('HttpLobbyClient.listMyLobbies', () => {
  const summaryFixture: components['schemas']['LobbySummary'] = {
    id: '7Hk2pQrS',
    code: 'A2B3C4',
    state: 'IN_PROGRESS',
    gridConfig: { width: 15, height: 12 },
    playerCount: 2,
    connectedCount: 1,
    lastActivityAt: '2026-05-10T18:00:00Z',
    progress: { solvedCells: 7, totalCells: 42 },
    title: 'Mardi soir',
    ownerless: false,
  };

  it('sends the session secret when listing and rebinding a guest session', async () => {
    const secrets: (string | null)[] = [];
    server.use(
      http.get(`${BASE_URL}/v1/sessions/:id/lobbies`, ({ request }) => {
        secrets.push(request.headers.get('X-Session-Secret'));
        return HttpResponse.json([]);
      }),
      http.post(`${BASE_URL}/v1/lobbies/players/rebind`, ({ request }) => {
        secrets.push(request.headers.get('X-Session-Secret'));
        return new HttpResponse(null, { status: 204 });
      }),
    );

    const anon = '0190e3a4-7a2c-7c9e-8f1a-9b2d3e4f5a6b' as SessionId;
    await makeClient().listMyLobbies(anon);
    await makeClient().rebindLobbySessions(anon);

    expect(secrets).toEqual([SESSION_SECRET, SESSION_SECRET]);
  });

  it('GETs the user-scoped lobbies at /v1/users/me/lobbies and maps the body (ADR-0066)', async () => {
    let calledUrl: string | null = null;
    server.use(
      http.get(`${BASE_URL}/v1/users/me/lobbies`, ({ request }) => {
        calledUrl = request.url;
        return HttpResponse.json([summaryFixture]);
      }),
    );

    const summaries = await makeClient().listMyLobbiesForUser();

    expect(calledUrl).toBe(`${BASE_URL}/v1/users/me/lobbies`);
    expect(summaries).toHaveLength(1);
    expect(summaries[0].id).toBe(summaryFixture.id);
  });

  it('keeps the players and the ownership when the server gives them', async () => {
    const players = [{ pseudonym: 'Joueur 1234', self: true }, { pseudonym: 'Renard 423', self: false }];
    server.use(http.get(`${BASE_URL}/v1/users/me/lobbies`, () => HttpResponse.json([{ ...summaryFixture, players, owned: true }])));

    expect((await makeClient().listMyLobbiesForUser())[0]).toMatchObject({ players, owned: true });
  });

  it.each([true, false])('keeps apart a race to finish, one that is not, and a shared game: %s', async (stillToFinish) => {
    server.use(http.get(`${BASE_URL}/v1/users/me/lobbies`, () => HttpResponse.json([{ ...summaryFixture, stillToFinish }, summaryFixture])));

    expect((await makeClient().listMyLobbiesForUser()).map((game) => game.stillToFinish)).toEqual([stillToFinish, undefined]);
  });

  it('GETs the session lobbies and maps the 200 array body to LobbySummary[]', async () => {
    let calledUrl: string | null = null;
    server.use(
      http.get(`${BASE_URL}/v1/sessions/:sessionId/lobbies`, ({ request }) => {
        calledUrl = request.url;
        return HttpResponse.json([summaryFixture]);
      }),
    );

    const summaries = await makeClient().listMyLobbies(sessionId);

    expect(calledUrl).toBe(`${BASE_URL}/v1/sessions/${sessionId}/lobbies`);
    expect(summaries).toHaveLength(1);
    expect(summaries[0]).toEqual({
      id: summaryFixture.id,
      code: summaryFixture.code,
      state: summaryFixture.state,
      gridConfig: summaryFixture.gridConfig,
      playerCount: summaryFixture.playerCount,
      connectedCount: summaryFixture.connectedCount,
      lastActivityAt: summaryFixture.lastActivityAt,
      progress: summaryFixture.progress,
      title: summaryFixture.title,
    });
  });

  it.each([
    ['a guest', () => makeClient().listMyLobbies(sessionId)],
    ['a signed-in player', () => makeClient().listMyLobbiesForUser()],
  ])('gives up on a list that never comes, for %s, as on a network failure', async (_who, list) => {
    const never = () => new Promise<never>(() => {});
    server.use(http.get(`${BASE_URL}/v1/users/me/lobbies`, never), http.get(`${BASE_URL}/v1/sessions/:sessionId/lobbies`, never));
    const real = AbortSignal.timeout.bind(AbortSignal);
    const timeout = vi.spyOn(AbortSignal, 'timeout').mockImplementation(() => real(30));
    await expectError(list(), { kind: 'upstream-unavailable', status: null });
    expect(timeout).toHaveBeenCalledExactlyOnceWith(10_000);
    timeout.mockRestore();
  });

  it('returns [] when the server responds with an empty array', async () => {
    server.use(
      http.get(`${BASE_URL}/v1/sessions/:sessionId/lobbies`, () => HttpResponse.json([])),
    );

    const summaries = await makeClient().listMyLobbies(sessionId);

    expect(summaries).toEqual([]);
  });

  it('lifts a 400 problem-details body into LobbyClientError(kind: validation)', async () => {
    const problem = problemBody(
      400,
      'sessionId must be a valid UUID',
      'https://bliss.example/errors/invalid-session-id',
    );
    server.use(
      http.get(`${BASE_URL}/v1/sessions/:sessionId/lobbies`, () => respondProblem(400, problem)),
    );

    await expectError(makeClient().listMyLobbies(sessionId), {
      kind: 'validation',
      status: 400,
      messageMatch: /sessionId must be a valid UUID/,
      type: problem.type,
    });
  });

  it('lifts a network failure (resolver throws) into LobbyClientError(kind: upstream-unavailable)', async () => {
    server.use(
      http.get(`${BASE_URL}/v1/sessions/:sessionId/lobbies`, () => HttpResponse.error()),
    );

    await expectError(makeClient().listMyLobbies(sessionId), {
      kind: 'upstream-unavailable',
      status: null,
    });
  });
});
