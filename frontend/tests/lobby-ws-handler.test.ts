import {
  afterAll,
  afterEach,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from 'vitest';
import { http, HttpResponse } from 'msw';
import { setupServer } from 'msw/node';

import type { GamePuzzle, Race } from '@/domain/game';
import { handlers } from '@/infrastructure/mocks/handlers';
import {
  __resetLobbyStore,
  BOT_PSEUDONYM,
  BOT_SESSION_ID,
  getLobby,
  updateLobby,
} from '@/infrastructure/mocks/handlers/lobbyStore';
import { giveUpRace, withRacers } from '@/infrastructure/mocks/handlers/raceStore';

// Contract test for the MSW lobby WebSocket handler. Drives the
// connect → snapshot → join → bot-joins → start → cellUpdate cycle
// through a real `WebSocket` instance — MSW's `ws.link()` overrides
// the global ctor so the same code path the browser bundle exercises
// is what's under test here.
//
// Timers are virtualized with `vi.useFakeTimers` so the bot-join delay
// (3s) and the bot keystroke loop (4-8s) don't slow the suite down.
// Only at unit-test level — preview-deploy verification is out of scope.

const BASE = 'wss://game.test';
const sessionId = '0190e3a4-7a2c-7c9e-8f1a-9b2d3e4f5a6b';
const pseudonym = 'Joueur 1234';

// The preview `whoami` answers as this account by default.
const account = { userId: '0190e3a4-7a2c-7c9e-8f1a-bbbbbbbbbbbb', displayName: 'Moineau 1' };
const newcomerSessionId = '0190e3a4-7a2c-7c9e-8f1a-cccccccccccc';

const server = setupServer(...handlers);

beforeAll(() => server.listen({ onUnhandledRequest: 'bypass' }));
afterEach(() => {
  server.resetHandlers(...handlers);
  vi.useRealTimers();
});
afterAll(() => server.close());
beforeEach(() => {
  __resetLobbyStore();
});

// Creates a lobby via REST so the WS handler has something to look up
// in the store, then opens a real WebSocket to the same id. Returns
// both the lobby id and the open socket once the initial `lobbyState`
// snapshot has been received.
async function createLobbyAndConnect(): Promise<{
  lobbyId: string;
  socket: WebSocket;
  frames: unknown[];
}> {
  const create = await fetch('https://game.test/v1/lobbies', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ ownerSessionId: sessionId, ownerPseudonym: pseudonym }),
  });
  const body = (await create.json()) as { id: string };
  const lobbyId = body.id;
  return { lobbyId, ...(await connect(lobbyId)) };
}

async function connect(lobbyId: string): Promise<{ socket: WebSocket; frames: unknown[] }> {
  const socket = new WebSocket(`${BASE}/v1/lobbies/${lobbyId}/ws`);
  const frames: unknown[] = [];
  socket.addEventListener('message', (event) => {
    const data = typeof event.data === 'string' ? event.data : '';
    try {
      frames.push(JSON.parse(data));
    } catch {
      // ignore non-JSON
    }
  });
  await new Promise<void>((resolve, reject) => {
    socket.addEventListener('open', () => resolve(), { once: true });
    socket.addEventListener('error', () => reject(new Error('socket error')), { once: true });
  });
  // Give the snapshot a microtask to land before the test inspects frames.
  await new Promise<void>((r) => setTimeout(r, 0));
  return { socket, frames };
}

// Frames are handled once the mock has verified the caller, so wait for the frame instead of a fixed delay.
function waitForFrame(frames: readonly unknown[], type: string): Promise<Record<string, unknown>> {
  return vi.waitFor(() => {
    const frame = (frames as ReadonlyArray<Record<string, unknown>>).find((f) => f.type === type);
    if (!frame) throw new Error(`no ${type} frame yet`);
    return frame;
  });
}

const send = (socket: WebSocket, frame: object): void => socket.send(JSON.stringify(frame));

describe('MSW lobby WebSocket handler', () => {
  it('emits a lobbyState snapshot on connect', async () => {
    const { socket, frames } = await createLobbyAndConnect();
    const snapshot = frames[0] as { type: string; players: Array<{ sessionId: string }>; state: string; game: unknown };
    expect(snapshot.type).toBe('lobbyState');
    expect(snapshot.state).toBe('WAITING');
    expect(snapshot.players).toHaveLength(1);
    expect(snapshot.players[0]?.sessionId).toBe(sessionId);
    expect(snapshot.game).toBeNull();
    socket.close();
  });

  it('answers a seated player who joins again with a snapshot, not a playerJoined', async () => {
    const { socket, frames } = await createLobbyAndConnect();
    frames.length = 0;
    send(socket, { type: 'joinLobby', sessionId, pseudonym });
    const snapshot = await waitForFrame(frames, 'lobbyState');
    expect(snapshot.players).toEqual([
      expect.objectContaining({ playerId: account.userId, sessionId, pseudonym: account.displayName }),
    ]);
    expect(frames).toHaveLength(1);
    socket.close();
  });

  it.each([
    { who: 'a guest', signedIn: false, playerId: newcomerSessionId, name: pseudonym },
    { who: 'a signed-in player', signedIn: true, playerId: account.userId, name: account.displayName },
  ])('seats $who under the right id and name, then credits their locks and rename to it', async ({ signedIn, playerId, name }) => {
    const { lobbyId, socket: hostSocket } = await createLobbyAndConnect();
    hostSocket.close();
    // Someone else hosts: the caller is a newcomer with the code.
    updateLobby(lobbyId, (lobby) => ({ ...lobby, ownerSessionId: BOT_SESSION_ID, players: [] }));
    if (!signedIn) {
      server.use(http.get('*/v1/auth/whoami', () => new HttpResponse(null, { status: 401 })));
    }

    const { socket, frames } = await connect(lobbyId);
    const code = getLobby(lobbyId)?.code;
    send(socket, { type: 'joinLobby', sessionId: newcomerSessionId, pseudonym, code });
    expect(await waitForFrame(frames, 'playerJoined')).toMatchObject({
      playerId,
      sessionId: newcomerSessionId,
      pseudonym: name,
    });

    send(socket, { type: 'renameSelf', newPseudonym: 'Merle 9' });
    expect(await waitForFrame(frames, 'playerRenamed')).toMatchObject({
      playerId,
      sessionId: newcomerSessionId,
    });
    expect(getLobby(lobbyId)?.players[0]?.pseudonym).toBe('Merle 9');

    send(socket, { type: 'startGame' });
    ['D', 'E', 'M', 'O'].forEach((letter, i) =>
      send(socket, { type: 'cellUpdate', row: 0, column: i + 1, letter }),
    );
    expect((await waitForFrame(frames, 'wordLocked')).lockedBy).toBe(playerId);
    expect((await waitForFrame(frames, 'cellUpdated')).sessionId).toBe(newcomerSessionId);
    socket.close();
  });

  it('lets the owner back in without a code after their seat was freed, but not another player', async () => {
    const { lobbyId, socket: first } = await createLobbyAndConnect();
    first.close();
    updateLobby(lobbyId, (lobby) => ({ ...lobby, players: [] }));

    const other = await connect(lobbyId);
    send(other.socket, { type: 'joinLobby', sessionId: newcomerSessionId, pseudonym });
    expect((await waitForFrame(other.frames, 'error')).errorType).toBe(
      'https://bliss.example/errors/wrong-code',
    );
    other.socket.close();

    const owner = await connect(lobbyId);
    send(owner.socket, { type: 'joinLobby', sessionId, pseudonym });
    expect((await waitForFrame(owner.frames, 'playerJoined')).playerId).toBe(account.userId);
    owner.socket.close();
  });

  it('schedules a bot playerJoined ~3s after connect', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const { socket, frames } = await createLobbyAndConnect();

    // Before the timer fires, no bot frame.
    expect(
      frames.find(
        (f): f is { type: string; sessionId: string } =>
          typeof f === 'object' && f !== null &&
          (f as { sessionId?: unknown }).sessionId === BOT_SESSION_ID,
      ),
    ).toBeUndefined();

    await vi.advanceTimersByTimeAsync(3_500);

    const botJoined = frames.find(
      (f): f is { type: string; sessionId: string; pseudonym: string } =>
        typeof f === 'object' && f !== null &&
        (f as { type?: unknown }).type === 'playerJoined' &&
        (f as { sessionId?: unknown }).sessionId === BOT_SESSION_ID,
    );
    expect(botJoined).toBeDefined();
    expect(botJoined?.pseudonym).toBe(BOT_PSEUDONYM);
    socket.close();
  });

  it('rebroadcasts a fresh lobbyState snapshot on setGridConfig', async () => {
    const { socket, frames } = await createLobbyAndConnect();
    frames.length = 0;
    socket.send(JSON.stringify({ type: 'setGridConfig', width: 7, height: 7 }));
    await waitForFrame(frames, 'lobbyState');
    const snapshot = frames.find(
      (f): f is { type: string; gridConfig: { width: number; height: number } } =>
        typeof f === 'object' && f !== null &&
        (f as { type?: unknown }).type === 'lobbyState',
    );
    expect(snapshot?.gridConfig).toEqual({ width: 7, height: 7 });
    socket.close();
  });

  it('emits gameStarted with a non-empty puzzle on startGame', async () => {
    const { socket, frames } = await createLobbyAndConnect();
    frames.length = 0;
    socket.send(JSON.stringify({ type: 'startGame' }));
    await waitForFrame(frames, 'gameStarted');
    const started = frames.find(
      (f): f is {
        type: string;
        puzzle: { width: number; cells: unknown[] };
        startedAt: string;
      } =>
        typeof f === 'object' && f !== null &&
        (f as { type?: unknown }).type === 'gameStarted',
    );
    expect(started).toBeDefined();
    expect(started?.puzzle.width).toBeGreaterThanOrEqual(5);
    expect(started?.puzzle.cells.length).toBeGreaterThan(0);
    expect(started?.startedAt).toMatch(/^\d{4}-\d{2}-\d{2}T/);
    socket.close();
  });

  it('echoes a client cellUpdate as a server-stamped cellUpdated', async () => {
    const { socket, frames } = await createLobbyAndConnect();
    // Need to go IN_PROGRESS first so cellEntries tracking is meaningful.
    socket.send(JSON.stringify({ type: 'startGame' }));
    await waitForFrame(frames, 'gameStarted');
    frames.length = 0;
    socket.send(
      JSON.stringify({ type: 'cellUpdate', row: 0, column: 1, letter: 'A' }),
    );
    await waitForFrame(frames, 'cellUpdated');
    const echoed = frames.find(
      (f): f is { type: string; row: number; column: number; letter: string; writtenAt: string } =>
        typeof f === 'object' && f !== null &&
        (f as { type?: unknown }).type === 'cellUpdated',
    );
    expect(echoed).toBeDefined();
    expect(echoed?.row).toBe(0);
    expect(echoed?.column).toBe(1);
    expect(echoed?.letter).toBe('A');
    expect(echoed?.writtenAt).toMatch(/^\d{4}-\d{2}-\d{2}T/);
    socket.close();
  });

  it('plays a race: private letters, friends who finish, a win I survive, then the next race', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const { lobbyId, socket, frames } = await createLobbyAndConnect();
    const last = (type: string) => (frames as Array<{ type: string; puzzle: GamePuzzle; race: Race }>).filter((f) => f.type === type).at(-1)!;
    const mine = () => last('raceState').race.standings[0];
    updateLobby(lobbyId, (lobby) => withRacers(lobby, 1));
    send(socket, { type: 'joinLobby', sessionId, pseudonym });
    send(socket, { type: 'setMode', mode: 'RACE' });
    send(socket, { type: 'startGame' });
    await waitForFrame(frames, 'raceState');
    const { puzzle } = last('gameStarted');
    const write = (row: number, column: number, letter: string, puzzleId = puzzle.id) => send(socket, { type: 'cellUpdate', row, column, letter, puzzleId });
    write(1, 1, 'Z', 'former');
    [...'DEMO'].forEach((letter, i) => write(0, i + 1, letter));
    await vi.waitFor(() => expect(mine()).toMatchObject({ playerId: account.userId, percent: 17 }));

    const second = await connect(lobbyId);
    expect(second.frames[0]).toMatchObject({ mode: 'RACE', game: { entries: [], lockedPositions: [] } });
    send(second.socket, { type: 'joinLobby', sessionId, pseudonym });
    await vi.waitFor(() => expect(second.frames.at(-1)).toMatchObject({ game: { entries: { length: 4 }, lockedPositions: { length: 4 } } }));
    second.socket.close();

    await vi.advanceTimersByTimeAsync(210_000);
    expect(last('raceState').race).toMatchObject({ nextStartAt: null, standings: [{ rank: null }, { rank: 1 }, { rank: 2 }] });
    for (const { kind, position } of puzzle.cells) if (kind === 'letter') write(position.row, position.column, 'A');
    await waitForFrame(frames, 'gameSolved');
    await vi.waitFor(() => expect(mine()).toMatchObject({ percent: 100, rank: 3, playing: false }));

    await vi.advanceTimersByTimeAsync(12_500);
    expect(last('gameStarted').puzzle.id).not.toBe(puzzle.id);
    expect(mine()).toMatchObject({ percent: 0, rank: null });
    socket.close();
  });

  it.each(['TOGETHER', 'RACE'])('starts again, or goes back to the room, once somebody has won: %s', async (mode) => {
    const { socket, frames } = await createLobbyAndConnect();
    const of = (type: string) => (frames as Array<{ type: string; puzzle: GamePuzzle; state: string; game: unknown }>).filter((f) => f.type === type);
    const finish = () => {
      const { puzzle } = of('gameStarted').at(-1)!;
      for (const { kind, position: { row, column } } of puzzle.cells) if (kind === 'letter') send(socket, { type: 'cellUpdate', row, column, letter: 'A', puzzleId: puzzle.id });
    };
    send(socket, { type: 'joinLobby', sessionId, pseudonym });
    send(socket, { type: 'setMode', mode });
    send(socket, { type: 'startGame' });
    send(socket, { type: 'rematch' });
    await waitForFrame(frames, 'gameStarted');
    finish();
    await vi.waitFor(() => expect(of('gameSolved')).toHaveLength(1));
    expect(of('gameStarted')).toHaveLength(1);

    send(socket, { type: 'rematch' });
    await vi.waitFor(() => expect(of('gameStarted')).toHaveLength(2));
    finish();
    await vi.waitFor(() => expect(of('gameSolved')).toHaveLength(2));
    const before = of('lobbyState').length;
    send(socket, { type: 'returnToSalon' });
    await vi.waitFor(() => expect(of('lobbyState')).toHaveLength(before + 1));
    expect(of('lobbyState').at(-1)).toMatchObject({ mode, state: 'WAITING', game: null });
    socket.close();
  });

  it('lets me give up a race, then starts the next one though nobody won', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const { lobbyId, socket, frames } = await createLobbyAndConnect();
    const of = (type: string) => (frames as Array<{ type: string; puzzle: GamePuzzle; race: Race }>).filter((f) => f.type === type);
    const race = () => of('raceState').at(-1)!.race;
    send(socket, { type: 'joinLobby', sessionId, pseudonym });
    send(socket, { type: 'setMode', mode: 'RACE' });
    send(socket, { type: 'startGame' });
    await waitForFrame(frames, 'raceState');
    const puzzleId = of('gameStarted')[0]!.puzzle.id;
    send(socket, { type: 'giveUp', puzzleId: 'former' });
    send(socket, { type: 'giveUp', puzzleId });
    await vi.waitFor(() => expect(race()).toMatchObject({ nextStartAt: null, standings: [{ playing: false, gaveUp: true, rank: null }, { playing: true }] }));
    expect(of('raceState')).toHaveLength(2);

    updateLobby(lobbyId, (lobby) => giveUpRace(lobby, BOT_SESSION_ID));
    expect(getLobby(lobbyId)).toMatchObject({ state: 'IN_PROGRESS', game: { race: { nextStartAt: expect.any(String), standings: [{ gaveUp: true }, { gaveUp: true }] } } });
    await vi.advanceTimersByTimeAsync(12_500);
    expect(of('gameStarted')).toHaveLength(2);
    expect(race().standings.every(({ playing, gaveUp }) => playing && !gaveUp)).toBe(true);
    socket.close();
  });

  it('lets the host end a race before anybody wins, once it is named', async () => {
    const { socket, frames } = await createLobbyAndConnect();
    const started = () => (frames as Array<{ type: string; puzzle: GamePuzzle }>).filter((f) => f.type === 'gameStarted');
    send(socket, { type: 'setMode', mode: 'RACE' });
    send(socket, { type: 'startGame' });
    await waitForFrame(frames, 'gameStarted');
    const puzzleId = started()[0]!.puzzle.id;
    for (const id of [undefined, 'former', puzzleId, puzzleId]) send(socket, { type: 'rematch', puzzleId: id });
    send(socket, { type: 'returnToSalon', puzzleId });
    await vi.waitFor(() => expect(frames.at(-1)).toMatchObject({ type: 'lobbyState', state: 'IN_PROGRESS' }));
    expect(started()).toHaveLength(2);
    send(socket, { type: 'returnToSalon', puzzleId: started()[1]!.puzzle.id });
    await vi.waitFor(() => expect(frames.at(-1)).toMatchObject({ type: 'lobbyState', state: 'WAITING', game: null }));
    socket.close();
  });
});
