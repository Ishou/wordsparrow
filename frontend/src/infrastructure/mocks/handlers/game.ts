// MSW handlers for the game/ bounded context (lobby REST + lobby WS).
// Mounted whenever `VITE_MOCK_GAME_API=true` — Cloudflare Pages
// previews opt in so a reviewer can click "Créer une partie", land on
// `/lobby/:id`, see the WaitingRoom, start a game, type into the
// grid, and feel another player typing back without a backend running.
// `pnpm dev` keeps this off by default so contributors run against a
// real game-api on localhost; a `.env.development.local` flip is the
// fallback when a contributor doesn't have it running. The entire
// `mocks/` tree tree-shakes out of production builds (both flags off
// in `.env`).
//
// Wire shapes mirror `game/api/openapi.yaml` (REST) and
// `game/api/asyncapi.yaml` (WebSocket) verbatim. Identifier formats per
// ADR-0003 §6 and ADR-0020 (LobbyId is base58 nanoid, sessions are
// UUID v7); errors are RFC 7807.

import { http, HttpResponse, ws } from 'msw';

import type { components } from '@/infrastructure/api/game/types';
import type { components as identityComponents } from '@/infrastructure/api/identity/types';

import { identityHandlers } from './identity';
import {
  BOT_PSEUDONYM,
  BOT_SESSION_ID,
  MOCK_ANSWERS,
  buildGameSession,
  deleteLobby,
  generateLobbyCode,
  generateLobbyId,
  getLobby,
  getLobbyByCode,
  putLobby,
  rekeySeats,
  updateLobby,
  type Lobby,
  type Player,
} from './lobbyStore';
import { advanceRace, giveUpRace, mayEnd, standingIn, startRace, withoutLetters, withoutPlayer, withRacers } from './raceStore';

type CreateLobbyRequest = components['schemas']['CreateLobbyRequest'];
type Problem = components['schemas']['Problem'];
type WhoAmI = identityComponents['schemas']['WhoAmIResponse'];

// Same base URL as the composition root; answered by `identityHandlers`, registered below into `gameHandlers`.
const WHOAMI_URL = `${import.meta.env.VITE_IDENTITY_API_BASE_URL ?? 'https://auth.wordsparrow.io'}/v1/auth/whoami`;

// Asks identity like the server's CookieVerifier, so a spec that overrides `whoami` changes both sides; any failure means guest.
async function verifyCaller(): Promise<WhoAmI | null> {
  try {
    const response = await fetch(WHOAMI_URL, { credentials: 'include' });
    return response.ok ? ((await response.json()) as WhoAmI) : null;
  } catch {
    return null;
  }
}

// ADR-0066 (e): the account id when signed in, else the device session id.
const playerIdOf = (caller: WhoAmI | null, sessionId: string): string =>
  caller?.userId ?? sessionId;

// LobbyId per ADR-0020: 8 chars from the URL-safe base58 alphabet.
const LOBBY_ID_PATTERN = /^[1-9A-HJ-NP-Za-km-z]{8}$/;

// `*://*/...` glob so MSW intercepts whatever host the adapters use —
// `wss://game.wordsparrow.io` in preview, `ws://localhost:7778` in dev.
const lobbyWs = ws.link('*://*/v1/lobbies/:lobbyId/ws');

// e2e outage seam (preview-only bundle, same tree-shake posture as `__msw__`).
let wsOutage = false;
let failLobbyFetches = 0;
const activeWsClients = new Set<{ close: (code?: number, reason?: string) => void; send: (data: string) => void }>();
const lobbyStateOf = (lobby: Lobby, joined: boolean) => JSON.stringify({
  type: 'lobbyState',
  players: lobby.players,
  ownerSessionId: lobby.ownerSessionId,
  state: lobby.state,
  mode: lobby.mode,
  gridConfig: lobby.gridConfig,
  ...(joined ? { code: lobby.code } : {}),
  game: joined ? lobby.game : withoutLetters(lobby).game,
});
const tellOwner = (lobbyId: string, owner: string | null, account: string | null) => {
  for (const c of activeWsClients) c.send(JSON.stringify({ type: 'ownershipChanged', lobbyId, newOwnerSessionId: owner, newOwnerUserId: account }));
};
const gameWsTestApi = {
  setOutage(value: boolean) { wsOutage = value; },
  dropAll() { for (const c of [...activeWsClients]) c.close(1011, 'e2e drop'); },
  failNextLobbyFetches(count: number) { failLobbyFetches = count; },
  // A "remote participant" writing while the local socket is down — only the rejoin snapshot can carry it back.
  injectEntry(lobbyId: string, row: number, column: number, letter: string) {
    updateLobby(lobbyId, (current) =>
      current.game
        ? {
            ...current,
            game: {
              ...current.game,
              entries: [
                ...current.game.entries.filter((e) => !(e.row === row && e.column === column)),
                { sessionId: BOT_SESSION_ID, row, column, letter, writtenAt: nowIso() },
              ],
            },
          }
        : current,
    );
  },
  // The ADR-0018 §5 grace elapsed while the client was offline: the seat is freed server-side.
  evict(lobbyId: string, sessionId: string) {
    updateLobby(lobbyId, (current) => ({
      ...current,
      players: current.players.filter((p) => p.sessionId !== sessionId),
    }));
  },
  // What the server tells a connection whose player has no seat any more (ADR-0029).
  sayGone() {
    for (const c of [...activeWsClients]) {
      c.send(JSON.stringify({ type: 'seatGone' }));
      c.send(JSON.stringify({ type: 'error', errorType: 'https://bliss.example/errors/wrong-code', title: 'Code de partie invalide', status: 403 }));
      setTimeout(() => c.close(1000, 'no seat'), 0);
    }
  },
  // A lobby owner is always let back in (ADR-0066 (b)), so only a non-owner can end up evicted.
  giveOwnershipToBot(lobbyId: string) {
    updateLobby(lobbyId, (current) => ({ ...current, ownerSessionId: BOT_SESSION_ID }));
  },
  // The host leaves for good: the bot, since the local player is the one who sees it.
  hostLeaves(lobbyId: string) {
    updateLobby(lobbyId, (current) => ({ ...current, ownerSessionId: BOT_SESSION_ID, ownerless: true }));
    tellOwner(lobbyId, null, null);
  },
  // Everybody but the local player goes away, or comes back.
  setAbsent(lobbyId: string, me: string, absent: boolean) {
    const next = updateLobby(lobbyId, (current) => ({ ...current, players: current.players.map((p) => (p.sessionId === me ? p : { ...p, absent: absent || undefined })) }));
    if (next) for (const c of activeWsClients) c.send(lobbyStateOf(next, true));
  },
  addRacers(lobbyId: string, count: number) { updateLobby(lobbyId, (current) => withRacers(current, count)); },
  deleteLobby,
  getLobby,
};
(globalThis as { __gameWsTest__?: typeof gameWsTestApi }).__gameWsTest__ = gameWsTestApi;

// Bot cadence — random in 4–8 s so the demo feels alive without being
// frantic. 3-s delay before join lets the reviewer see the empty
// WaitingRoom first, then watch the bot pop in.
const BOT_TICK_MIN_MS = 4_000;
const BOT_TICK_MAX_MS = 8_000;
const BOT_JOIN_DELAY_MS = 3_000;
// Bot presence cadence — slightly faster than the typing tick so the
// reviewer sees the cursor wander between keystrokes. ~3 s feels alive
// without being distracting on a single screen.
const BOT_PRESENCE_TICK_MS = 3_000;
// At 1 to 5 % a tick, the fastest racer takes 40 s and the slowest a little over 3 min.
const RACE_TICK_MS = 2_000;
const racerPace = (index: number): number => 1 + ((index * 4) % 5);

const ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';
const randomLetter = (): string =>
  ALPHABET.charAt(Math.floor(Math.random() * ALPHABET.length));
const nowIso = (): string => new Date().toISOString();

function problem(status: number, type: string, title: string, detail: string): Response {
  const body: Problem = { type, title, status, detail };
  return HttpResponse.json(body, {
    status,
    headers: { 'content-type': 'application/problem+json' },
  });
}

const authRequired = (): Response =>
  problem(
    401,
    'https://bliss.example/errors/auth-required',
    'Authentification requise',
    'Cette action nécessite une connexion.',
  );

export const gameHandlers = [
  // Identity-api endpoints verifyCaller() reads — shared with survey.ts's /contribuer auth gate.
  ...identityHandlers,

  // POST /v1/lobbies — owner creates a lobby; server mints LobbyId and
  // returns the full resource. Persists in the in-memory store so the
  // subsequent route loader's `GET /v1/lobbies/:id` resolves the body.
  http.post('*/v1/lobbies', async ({ request }) => {
    let body: CreateLobbyRequest;
    try {
      body = (await request.json()) as CreateLobbyRequest;
    } catch {
      return problem(
        400,
        'https://bliss.example/errors/invalid-lobby-create-request',
        'Invalid request body',
        'Body is not valid JSON.',
      );
    }
    if (!body?.ownerSessionId || !body?.ownerPseudonym) {
      return problem(
        400,
        'https://bliss.example/errors/invalid-lobby-create-request',
        'Invalid request body',
        '`ownerSessionId` and `ownerPseudonym` are required.',
      );
    }

    // ADR-0083: guests cannot host.
    const caller = await verifyCaller();
    if (!caller) return authRequired();

    const id = generateLobbyId();
    const player: Player = {
      playerId: caller.userId,
      sessionId: body.ownerSessionId,
      pseudonym: caller.displayName,
      joinedAt: nowIso(),
    };
    const lobby: Lobby = {
      id,
      ownerSessionId: body.ownerSessionId,
      players: [player],
      state: 'WAITING',
      mode: 'TOGETHER',
      gridConfig: { width: 5, height: 5 },
      // ADR-0003 §6: `game` is in `required`; `null` (still WAITING) is
      // the explicit blank value, not absence.
      game: null,
      // Mirror the server: every new lobby carries a Crockford-style
      // join code that the Accueil "Rejoindre avec un code" flow types.
      code: generateLobbyCode(),
      ownerless: false,
    };
    putLobby(lobby);

    return HttpResponse.json(lobby, {
      status: 201,
      headers: { Location: `/v1/lobbies/${id}` },
    });
  }),

  // preview→prod leak guard: anon→authed hook fires rebind on first paint (ADR-0007 §5).
  http.post('*/v1/lobbies/players/rebind', async ({ request }) => {
    const caller = await verifyCaller();
    if (!caller) return authRequired();
    let body: { anonSessionId?: string };
    try {
      body = (await request.json()) as { anonSessionId?: string };
    } catch {
      body = {};
    }
    if (!body?.anonSessionId) {
      return problem(
        400,
        'https://bliss.example/errors/invalid-rebind-request',
        'Invalid request body',
        '`anonSessionId` is required.',
      );
    }
    const { anonSessionId } = body;
    // A guest seat is one still keyed on its device session.
    rekeySeats(
      (seat) => seat.sessionId === anonSessionId && seat.playerId === anonSessionId,
      (seat) => ({ ...seat, playerId: caller.userId, pseudonym: caller.displayName }),
    );
    return new HttpResponse(null, { status: 204 });
  }),

  // symmetric pre-logout path; same prod-leak class as rebind (ADR-0007 §5).
  http.post('*/v1/lobbies/players/unbind', async ({ request }) => {
    const caller = await verifyCaller();
    if (!caller) return authRequired();
    let body: { anonPseudonym?: string };
    try {
      body = (await request.json()) as { anonPseudonym?: string };
    } catch {
      body = {};
    }
    if (!body?.anonPseudonym) {
      return problem(
        400,
        'https://bliss.example/errors/invalid-unbind-request',
        'Invalid request body',
        '`anonPseudonym` is required.',
      );
    }
    const { anonPseudonym } = body;
    rekeySeats(
      (seat) => seat.playerId === caller.userId,
      (seat) => ({ ...seat, playerId: seat.sessionId, pseudonym: anonPseudonym }),
    );
    return new HttpResponse(null, { status: 204 });
  }),

  // GET /v1/lobbies/by-code/:code — must match before the `:lobbyId`
  // catch-all below; MSW dispatches the first matching handler.
  http.get('*/v1/lobbies/by-code/:code', ({ params }) => {
    const code = String(params.code);
    if (!/^[A-HJKM-NP-Z2-9]{6}$/.test(code)) {
      return problem(
        400,
        'https://bliss.example/errors/invalid-lobby-code',
        'Invalid code',
        `\`${code}\` does not match the lobby-code pattern.`,
      );
    }
    const lobby = getLobbyByCode(code);
    if (!lobby) {
      return problem(
        404,
        'https://bliss.example/errors/lobby-not-found',
        'Lobby not found',
        `No lobby with code ${code}.`,
      );
    }
    return HttpResponse.json(lobby);
  }),

  // GET /v1/sessions/:sessionId/lobbies — list lobbies the session is
  // a member of. ADR-0039 "Mes parties" surface. Preview returns an
  // empty list by default. No 404 here — an
  // empty array is the "no lobbies" answer (would leak whether the
  // session has ever played otherwise).
  http.get('*/v1/sessions/:sessionId/lobbies', () => HttpResponse.json([])),

  // GET /v1/users/me/lobbies — cross-device authed list (ADR-0066); 401 anon, [] authed. Tests override for data.
  http.get('*/v1/users/me/lobbies', async () =>
    (await verifyCaller())
      ? HttpResponse.json([])
      : problem(
          401,
          'https://bliss.example/errors/unauthenticated',
          'unauthenticated',
          'Cookie missing, expired, or rejected by identity-api.',
        )),

  // POST /v1/lobbies/:lobbyId/ownership — claim an ownerless lobby
  // (ADR-0098 §2). Cookie-authed; no body. Returns the Lobby snapshot with
  // the caller as owner. Must be registered before the `:lobbyId` GET so the
  // `/ownership` suffix does not fall through to the snapshot handler.
  http.post('*/v1/lobbies/:lobbyId/ownership', async ({ params }) => {
    const lobbyId = String(params.lobbyId);
    if (!LOBBY_ID_PATTERN.test(lobbyId)) {
      return problem(
        400,
        'https://bliss.example/errors/invalid-lobby-id',
        'Invalid lobbyId',
        `\`${lobbyId}\` does not match the base58 nanoid pattern.`,
      );
    }
    const caller = await verifyCaller();
    if (!caller) return authRequired();
    const lobby = getLobby(lobbyId);
    if (!lobby) {
      return problem(
        404,
        'https://bliss.example/errors/lobby-not-found',
        'Lobby not found',
        `No lobby with id ${lobbyId}.`,
      );
    }
    // Claim clears the ownerless flag; the caller becomes the owner.
    const owner = lobby.players.find((p) => p.playerId === caller.userId)?.sessionId ?? lobby.ownerSessionId;
    const claimed = updateLobby(lobbyId, (current) => ({ ...current, ownerSessionId: owner, ownerless: false }));
    tellOwner(lobbyId, owner, caller.userId);
    return HttpResponse.json(claimed ?? lobby);
  }),

  // DELETE /v1/lobbies/:lobbyId/ownership — relinquish (ADR-0098 §2 amendment).
  // Synchronous REST write: nulls owner_user_id server-side and returns the
  // now-ownerless snapshot, so the "Démarrer une nouvelle partie" flow can
  // create without racing a WS frame.
  http.delete('*/v1/lobbies/:lobbyId/ownership', async ({ params }) => {
    const lobbyId = String(params.lobbyId);
    if (!LOBBY_ID_PATTERN.test(lobbyId)) {
      return problem(
        400,
        'https://bliss.example/errors/invalid-lobby-id',
        'Invalid lobbyId',
        `\`${lobbyId}\` does not match the base58 nanoid pattern.`,
      );
    }
    if (!(await verifyCaller())) return authRequired();
    const lobby = getLobby(lobbyId);
    if (!lobby) {
      return problem(
        404,
        'https://bliss.example/errors/lobby-not-found',
        'Lobby not found',
        `No lobby with id ${lobbyId}.`,
      );
    }
    const relinquished = updateLobby(lobbyId, (current) => ({ ...current, ownerless: true }));
    return HttpResponse.json(relinquished ?? lobby);
  }),

  // DELETE /v1/lobbies/:lobbyId/membership — leave a game from the lists
  // (ADR-0098 §6, 2026-07-08 amendment). Drops the caller's seat; the server
  // destroys the lobby when it ends up ownerless-and-empty. Preview mirrors
  // that by removing the lobby from the store so the refetched list drops the
  // row. Must precede the `:lobbyId` GET so `/membership` never falls through.
  http.delete('*/v1/lobbies/:lobbyId/membership', async ({ params }) => {
    const lobbyId = String(params.lobbyId);
    if (!LOBBY_ID_PATTERN.test(lobbyId)) {
      return problem(
        400,
        'https://bliss.example/errors/invalid-lobby-id',
        'Invalid lobbyId',
        `\`${lobbyId}\` does not match the base58 nanoid pattern.`,
      );
    }
    if (!(await verifyCaller())) return authRequired();
    if (!getLobby(lobbyId)) {
      return problem(
        404,
        'https://bliss.example/errors/lobby-not-found',
        'Lobby not found',
        `No lobby with id ${lobbyId}.`,
      );
    }
    deleteLobby(lobbyId);
    return new HttpResponse(null, { status: 204 });
  }),

  http.delete('*/v1/sessions/:sessionId/lobbies/:lobbyId', ({ params }) => {
    deleteLobby(String(params.lobbyId));
    return new HttpResponse(null, { status: 204 });
  }),

  // GET /v1/lobbies/:lobbyId — replay the persisted lobby.
  http.get('*/v1/lobbies/:lobbyId', ({ params }) => {
    // e2e seam: a dropped request (network error), NOT a 404 — the loader retry must recover from it silently.
    if (failLobbyFetches > 0) {
      failLobbyFetches -= 1;
      return HttpResponse.error();
    }
    const lobbyId = String(params.lobbyId);
    if (!LOBBY_ID_PATTERN.test(lobbyId)) {
      return problem(
        400,
        'https://bliss.example/errors/invalid-lobby-id',
        'Invalid lobbyId',
        `\`${lobbyId}\` does not match the base58 nanoid pattern.`,
      );
    }
    const lobby = getLobby(lobbyId);
    if (!lobby) {
      return problem(
        404,
        'https://bliss.example/errors/lobby-not-found',
        'Lobby not found',
        `No lobby with id ${lobbyId}.`,
      );
    }
    return HttpResponse.json({ ...withoutLetters(lobby), code: undefined });
  }),
];

// `addEventListener` returns the `WebSocketHandler` that `setupWorker`
// expects in its handler array — capture and export it below.
const lobbyWsHandler = lobbyWs.addEventListener('connection', ({ client, params }) => {
  const lobbyId = String(params.lobbyId);
  // e2e outage: the "server" is down — involuntary close, no error frame.
  if (wsOutage) {
    client.close(1011, 'outage');
    return;
  }
  // Per-connection state. Closing the socket clears every timer so a
  // reload does not leak setTimeout callbacks into the next session.
  let joinTimer: ReturnType<typeof setTimeout> | null = null;
  let tickTimer: ReturnType<typeof setTimeout> | null = null;
  let presenceTimer: ReturnType<typeof setTimeout> | null = null;
  let botJoined = false;
  // Verified once at connect, like the server's cookie check; the message handler waits for it.
  const callerPromise = verifyCaller();
  let joinedSessionId: string | null = null;
  // Frames sent before any joinLobby are attributed to the owner, the local player in a preview.
  const callerSessionId = (): string =>
    joinedSessionId ?? getLobby(lobbyId)?.ownerSessionId ?? '00000000-0000-0000-0000-000000000000';
  // CellKey → latest letter, used for the relaxed "all cells filled"
  // gameSolved trigger.
  const cellEntries = new Map<string, string>();
  const cellKey = (row: number, column: number): string => `${row},${column}`;

  const sendSnapshot = (): void => {
    const lobby = getLobby(lobbyId);
    if (!lobby) return;
    client.send(lobbyStateOf(lobby, joinedSessionId !== null));
  };

  const ensureBotJoined = (): void => {
    if (botJoined) return;
    const joinedAt = nowIso();
    updateLobby(lobbyId, (current) =>
      current.players.some((p) => p.sessionId === BOT_SESSION_ID)
        ? current
        : {
            ...current,
            players: [
              ...current.players,
              { playerId: BOT_SESSION_ID, sessionId: BOT_SESSION_ID, pseudonym: BOT_PSEUDONYM, joinedAt },
            ],
          },
    );
    botJoined = true;
    client.send(
      JSON.stringify({
        type: 'playerJoined',
        playerId: BOT_SESSION_ID,
        sessionId: BOT_SESSION_ID,
        pseudonym: BOT_PSEUDONYM,
        joinedAt,
      }),
    );
  };

  const publishRace = (mutator: (current: Lobby) => Lobby): void => {
    const race = updateLobby(lobbyId, mutator)?.game?.race;
    if (race) client.send(JSON.stringify({ type: 'raceState', race }));
  };

  const beginRace = (): void => {
    ensureBotJoined();
    const next = updateLobby(lobbyId, startRace);
    if (!next?.game) return;
    cellEntries.clear();
    lockedKeys.clear();
    client.send(JSON.stringify({ type: 'gameStarted', puzzle: next.game.puzzle, startedAt: next.game.startedAt }));
    publishRace((current) => current);
  };

  // Bot keystroke loop. Picks a random letter cell and emits a
  // `cellUpdated` frame stamped as the bot. Reschedules itself so the
  // cadence randomizes per beat. Halts when the lobby leaves IN_PROGRESS.
  const scheduleBotTick = (): void => {
    const delay =
      BOT_TICK_MIN_MS + Math.floor(Math.random() * (BOT_TICK_MAX_MS - BOT_TICK_MIN_MS));
    tickTimer = setTimeout(() => {
      const lobby = getLobby(lobbyId);
      if (!lobby || lobby.state !== 'IN_PROGRESS' || !lobby.game) return;
      const letterCells = lobby.game.puzzle.cells.filter((c) => c.kind === 'letter');
      if (letterCells.length === 0) return;
      const target = letterCells[Math.floor(Math.random() * letterCells.length)]!;
      client.send(
        JSON.stringify({
          type: 'cellUpdated',
          sessionId: BOT_SESSION_ID,
          row: target.position.row,
          column: target.position.column,
          letter: randomLetter(),
          writtenAt: nowIso(),
        }),
      );
      scheduleBotTick();
    }, delay);
  };

  // Bot presence loop. Emits a `presenceUpdated` frame at a random
  // letter cell every ~3 s while IN_PROGRESS, so reviewers can see the
  // PresenceOverlay (cursor ring + word tint + chip) in action without
  // opening a second tab. Direction alternates randomly so the word
  // tint changes axis between ticks. Halts when the lobby leaves
  // IN_PROGRESS — the closing-tick guard inside ensures we drop the
  // timer once the game is solved.
  const scheduleBotPresence = (): void => {
    presenceTimer = setTimeout(() => {
      const lobby = getLobby(lobbyId);
      if (!lobby || lobby.state !== 'IN_PROGRESS' || !lobby.game) return;
      const letterCells = lobby.game.puzzle.cells.filter((c) => c.kind === 'letter');
      if (letterCells.length === 0) return;
      const target = letterCells[Math.floor(Math.random() * letterCells.length)]!;
      const direction = Math.random() < 0.5 ? 'across' : 'down';
      client.send(
        JSON.stringify({
          type: 'presenceUpdated',
          sessionId: BOT_SESSION_ID,
          row: target.position.row,
          column: target.position.column,
          direction,
        }),
      );
      scheduleBotPresence();
    }, BOT_PRESENCE_TICK_MS);
  };

  // Track positions already locked so we never re-emit a `wordLocked` for
  // the same word. Mirrors the server-side monotonic-additive contract.
  const lockedKeys = new Set<string>();

  // After a successful `cellUpdate`, walk every clue containing the
  // just-filled position; for each whose letters all match `MOCK_ANSWERS`,
  // emit a `wordLocked`. Crossing fills emit one frame whose `positions`
  // is the union of both words.
  const maybeFireWordLocked = (
    lobby: Lobby,
    justRow: number,
    justCol: number,
    lockedBy: string,
  ): void => {
    if (!lobby.game) return;
    const clues = lobby.game.puzzle.clues;
    const newLocks: Array<{ row: number; column: number }> = [];
    // ADR-0085: a fully-filled candidate word that does NOT match answers rejects (mirror of wordLocked).
    const rejected = new Map<string, { row: number; column: number }>();
    for (const clue of clues) {
      const positions: Array<{ row: number; column: number }> = [];
      for (let i = 0; i < clue.length; i++) {
        const r = clue.start.row + (clue.direction === 'down' ? i : 0);
        const c = clue.start.column + (clue.direction === 'across' ? i : 0);
        positions.push({ row: r, column: c });
      }
      const includesJust = positions.some(
        (p) => p.row === justRow && p.column === justCol,
      );
      if (!includesJust) continue;
      // Skip already-locked words.
      if (positions.every((p) => lockedKeys.has(`${p.row},${p.column}`))) continue;
      const allFilled = positions.every(
        (p) => cellEntries.get(`${p.row},${p.column}`) != null,
      );
      if (!allFilled) continue;
      const allCorrect = positions.every((p) => {
        const key = `${p.row},${p.column}`;
        const placed = cellEntries.get(key);
        const expected = MOCK_ANSWERS.get(key);
        return placed != null && expected != null && placed === expected;
      });
      if (allCorrect) {
        for (const p of positions) {
          const key = `${p.row},${p.column}`;
          if (!lockedKeys.has(key)) {
            lockedKeys.add(key);
            newLocks.push(p);
          }
        }
      } else {
        for (const p of positions) rejected.set(`${p.row},${p.column}`, p);
      }
    }
    if (newLocks.length > 0) {
      updateLobby(lobbyId, (current) => ({
        ...current,
        game: current.game
          ? {
              ...current.game,
              lockedPositions: [
                ...current.game.lockedPositions,
                ...newLocks.map((p) => ({ ...p, lockedBy })),
              ].sort((a, b) => a.row - b.row || a.column - b.column),
            }
          : current.game,
      }));
      client.send(
        JSON.stringify({
          type: 'wordLocked',
          positions: newLocks,
          lockedBy,
          lockedAt: nowIso(),
        }),
      );
    }
    // Never shake a cell that just locked via a crossing correct word.
    for (const p of newLocks) rejected.delete(`${p.row},${p.column}`);
    if (rejected.size > 0) {
      client.send(
        JSON.stringify({
          type: 'wordRejected',
          positions: [...rejected.values()],
          rejectedAt: nowIso(),
        }),
      );
    }
  };

  // Mock relaxation: emit `gameSolved` once every non-block cell holds
  // any letter. The route consumes `durationMs` to freeze the timer
  // and the modal; `finalEntries` is the cell list we just collected.
  const maybeFireGameSolved = (): void => {
    const lobby = getLobby(lobbyId);
    if (!lobby?.game || (lobby.mode !== 'RACE' && lobby.state !== 'IN_PROGRESS')) return;
    const letterCells = lobby.game.puzzle.cells.filter((c) => c.kind === 'letter');
    if (letterCells.length === 0 || cellEntries.size < letterCells.length) return;
    const durationMs = Date.now() - new Date(lobby.game.startedAt).getTime();
    if (lobby.mode !== 'RACE') updateLobby(lobbyId, (current) => ({
      ...current,
      state: 'COMPLETED',
      game: current.game ? { ...current.game, completedAt: nowIso() } : current.game,
    }));
    if (tickTimer) clearTimeout(tickTimer);
    tickTimer = null;
    if (presenceTimer) clearTimeout(presenceTimer);
    presenceTimer = null;
    client.send(
      JSON.stringify({
        type: 'gameSolved',
        durationMs,
        finalEntries: Array.from(cellEntries.entries()).map(([key, letter]) => {
          const [row, column] = key.split(',').map(Number);
          return { row: row!, column: column!, letter };
        }),
      }),
    );
  };

  // 1. Initial snapshot — or the server's honest 404 (error frame + policy close), mirroring LobbyWebSocketRoute's lobby-unknown branch.
  if (!getLobby(lobbyId)) {
    client.send(
      JSON.stringify({
        type: 'error',
        errorType: 'https://bliss.example/errors/protocol',
        title: 'Salon introuvable',
        detail: `Aucun salon avec l'identifiant ${lobbyId} n'existe.`,
        status: 404,
      }),
    );
    // Macrotask close: a sync close would drop the 404 frame before the interceptor's send microtask runs.
    setTimeout(() => client.close(1008, 'lobby not found'), 0);
    return;
  }
  activeWsClients.add(client);
  // Reconnect: seed the per-connection caches from the persisted session so lock enforcement survives a socket swap.
  const existingGame = getLobby(lobbyId)?.game;
  for (const e of existingGame?.entries ?? []) cellEntries.set(cellKey(e.row, e.column), e.letter);
  for (const p of existingGame?.lockedPositions ?? []) lockedKeys.add(cellKey(p.row, p.column));
  sendSnapshot();

  const raceTimer = setInterval(() => {
    const lobby = getLobby(lobbyId);
    const race = lobby?.game?.race;
    if (!race || Date.parse(lobby.game!.startedAt) > Date.now()) return;
    if (race.nextStartAt && Date.parse(race.nextStartAt) <= Date.now()) return beginRace();
    const isMe = (playerId: string): boolean => lobby.players.some((p) => p.playerId === playerId && p.sessionId === callerSessionId());
    if (!race.standings.some((s) => s.playing && !isMe(s.playerId))) return;
    publishRace((current) => advanceRace(current, (s, i) => s.percent + (isMe(s.playerId) ? 0 : racerPace(i))));
  }, RACE_TICK_MS);

  // 2. Schedule the bot's delayed join.
  joinTimer = setTimeout(() => {
    ensureBotJoined();
    sendSnapshot();
  }, BOT_JOIN_DELAY_MS);

  // 3. Inbound message handler. Top-level `type` discriminates per
  //    AsyncAPI; unknown frames are silently dropped (forward-compat).
  client.addEventListener('message', async (event) => {
    // Every frame awaits the same promise, so frames are still handled in the order they came.
    const caller = await callerPromise;
    const raw = typeof event.data === 'string' ? event.data : null;
    if (!raw) return;
    let parsed: unknown;
    try {
      parsed = JSON.parse(raw);
    } catch {
      return;
    }
    if (!parsed || typeof parsed !== 'object' || !('type' in parsed)) return;
    const type = (parsed as { type: unknown }).type;

    switch (type) {
      case 'joinLobby': {
        const join = parsed as unknown as {
          sessionId: string;
          pseudonym: string;
          code?: string;
        };
        const lobbyNow = getLobby(lobbyId);
        const playerId = playerIdOf(caller, join.sessionId);
        const isSeated = lobbyNow?.players.some((p) => p.playerId === playerId) ?? false;
        const isOwner = lobbyNow?.ownerSessionId === join.sessionId;
        // ADR-0027: only newcomers need the code; a seated player and the owner get back in without it.
        if (!isSeated && !isOwner && (join.code == null || join.code !== lobbyNow?.code)) {
          client.send(
            JSON.stringify({
              type: 'error',
              errorType: 'https://bliss.example/errors/wrong-code',
              title: 'Code de partie invalide',
              detail: 'Demandez le code à l’organisateur.',
              status: 403,
            }),
          );
          return;
        }
        joinedSessionId = join.sessionId;
        if (isSeated) {
          // Not a new arrival: the server announces nothing and sends this socket a fresh snapshot.
          updateLobby(lobbyId, (current) => ({
            ...current,
            players: current.players.map((p) =>
              p.playerId === playerId ? { ...p, sessionId: join.sessionId } : p,
            ),
          }));
          sendSnapshot();
          return;
        }
        const player: Player = {
          playerId,
          sessionId: join.sessionId,
          pseudonym: caller?.displayName ?? join.pseudonym,
          joinedAt: nowIso(),
        };
        updateLobby(lobbyId, (current) => ({ ...current, players: [...current.players, player] }));
        client.send(JSON.stringify({ type: 'playerJoined', ...player }));
        sendSnapshot();
        return;
      }

      case 'setGridConfig': {
        const cfg = parsed as unknown as { width: number; height: number };
        updateLobby(lobbyId, (current) => ({
          ...current,
          gridConfig: { width: cfg.width, height: cfg.height },
        }));
        sendSnapshot();
        return;
      }

      case 'setMode': {
        const { mode } = parsed as unknown as { mode: Lobby['mode'] };
        updateLobby(lobbyId, (current) => (current.state === 'WAITING' ? { ...current, mode } : current));
        return sendSnapshot();
      }

      case 'giveUp': {
        const { puzzleId } = parsed as unknown as { puzzleId: string };
        if (puzzleId !== getLobby(lobbyId)?.game?.puzzle.id) return;
        return publishRace((current) => giveUpRace(current, playerIdOf(caller, callerSessionId())));
      }

      case 'returnToSalon': {
        const { puzzleId } = parsed as { puzzleId?: string };
        updateLobby(lobbyId, (current) => (mayEnd(current, puzzleId) ? { ...current, state: 'WAITING', game: null } : current));
        return sendSnapshot();
      }

      case 'rematch':
      case 'startGame': {
        const lobby = getLobby(lobbyId);
        if (type === 'rematch' && lobby && !mayEnd(lobby, (parsed as { puzzleId?: string }).puzzleId)) return;
        if (lobby?.mode === 'RACE') return beginRace();
        cellEntries.clear();
        lockedKeys.clear();
        const session = buildGameSession();
        updateLobby(lobbyId, (current) => ({
          ...current,
          state: 'IN_PROGRESS',
          game: session,
        }));
        client.send(
          JSON.stringify({
            type: 'gameStarted',
            puzzle: session.puzzle,
            startedAt: session.startedAt,
          }),
        );
        scheduleBotTick();
        scheduleBotPresence();
        return;
      }

      case 'cellUpdate': {
        const upd = parsed as unknown as {
          row: number;
          column: number;
          letter: string | null;
          puzzleId?: string;
        };
        const key = cellKey(upd.row, upd.column);
        // Locked cells reject writes silently — no broadcast, no state
        // mutation. Mirrors the server's `UpdateCellUseCase` short-circuit
        // when `position in session.lockedPositions`.
        if (lockedKeys.has(key)) return;
        const lobby = getLobby(lobbyId);
        const sessionId = callerSessionId();
        const playerId = playerIdOf(caller, sessionId);
        const inRace = lobby?.mode === 'RACE';
        if (inRace && (upd.puzzleId !== lobby.game?.puzzle.id || !standingIn(lobby, playerId)?.playing)) return;
        // Echo via canonical broadcast — last-write-wins, server-stamped.
        client.send(
          JSON.stringify({
            type: 'cellUpdated',
            sessionId,
            row: upd.row,
            column: upd.column,
            letter: upd.letter,
            writtenAt: nowIso(),
          }),
        );
        if (upd.letter == null) cellEntries.delete(key);
        else cellEntries.set(key, upd.letter);
        // Persist into the store so the rejoin `lobbyState` snapshot resyncs the board, mirroring the real server.
        updateLobby(lobbyId, (current) =>
          current.game
            ? {
                ...current,
                game: {
                  ...current.game,
                  entries: [
                    ...current.game.entries.filter(
                      (e) => !(e.row === upd.row && e.column === upd.column),
                    ),
                    ...(upd.letter == null
                      ? []
                      : [{
                          sessionId,
                          row: upd.row,
                          column: upd.column,
                          letter: upd.letter,
                          writtenAt: nowIso(),
                        }]),
                  ],
                },
              }
            : current,
        );
        if (lobby) maybeFireWordLocked(lobby, upd.row, upd.column, playerId);
        maybeFireGameSolved();
        if (!inRace) return;
        const letters = lobby.game!.puzzle.cells.filter((c) => c.kind === 'letter').length;
        const percent = cellEntries.size === letters ? 100 : Math.floor((100 * lockedKeys.size) / letters);
        if (percent === standingIn(lobby, playerId)?.percent) return;
        publishRace((current) => advanceRace(current, (s) => (s.playerId === playerId ? percent : s.percent)));
        return;
      }

      case 'cellFocus': {
        // The bot answers a player's cellFocus by emitting its own
        // presenceUpdated at a randomly-chosen letter cell. That keeps
        // the overlay alive and visible to a single reviewer without a
        // second tab — every time the player focuses a cell, the bot
        // "looks somewhere" too. Bursts compress server-side because
        // the player's cellFocus is already debounced client-side at
        // 200 ms (`WebSocketGameClient`).
        const lobby = getLobby(lobbyId);
        if (!lobby || lobby.mode === 'RACE' || lobby.state !== 'IN_PROGRESS' || !lobby.game) return;
        const letterCells = lobby.game.puzzle.cells.filter((c) => c.kind === 'letter');
        if (letterCells.length === 0) return;
        const target = letterCells[Math.floor(Math.random() * letterCells.length)]!;
        const direction = Math.random() < 0.5 ? 'across' : 'down';
        client.send(
          JSON.stringify({
            type: 'presenceUpdated',
            sessionId: BOT_SESSION_ID,
            row: target.position.row,
            column: target.position.column,
            direction,
          }),
        );
        return;
      }

      case 'renameSelf': {
        const rn = parsed as unknown as { newPseudonym: string };
        const sessionId = callerSessionId();
        const playerId = playerIdOf(caller, sessionId);
        updateLobby(lobbyId, (current) => ({
          ...current,
          players: current.players.map((p) =>
            p.playerId === playerId ? { ...p, pseudonym: rn.newPseudonym } : p,
          ),
        }));
        client.send(
          JSON.stringify({
            type: 'playerRenamed',
            playerId,
            sessionId,
            newPseudonym: rn.newPseudonym,
          }),
        );
        return;
      }

      case 'rotateCode': {
        // ADR-0029: owner-only rotation. Preview always accepts (the
        // owner is always the local player in MSW mode).
        if (!getLobby(lobbyId)) return;
        const newCode = generateLobbyCode();
        updateLobby(lobbyId, (current) => ({ ...current, code: newCode }));
        sendSnapshot();
        return;
      }

      case 'removePlayer': {
        const { playerId } = parsed as unknown as { playerId: string };
        updateLobby(lobbyId, (current) => withoutPlayer({ ...current, code: generateLobbyCode() }, playerId));
        client.send(JSON.stringify({ type: 'playerLeft', playerId }));
        sendSnapshot();
        publishRace((current) => current);
        return;
      }

      case 'leaveLobby':
      default:
        return;
    }
  });

  // 4. Cleanup on close — fires even on abnormal terminations.
  client.addEventListener('close', () => {
    activeWsClients.delete(client);
    if (joinTimer) clearTimeout(joinTimer);
    if (tickTimer) clearTimeout(tickTimer);
    if (presenceTimer) clearTimeout(presenceTimer);
    clearInterval(raceTimer);
  });
});

export const gameWsHandler = lobbyWsHandler;
