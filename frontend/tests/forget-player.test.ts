import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createProgressSyncService, type ProgressSyncClient } from '@/application/progress';
import { reportGuardKey } from '@/application/signalement/reportClue';
import type { LobbyId } from '@/domain/game';

const GRID = 'grid-1';
const PLACE = { position: { row: 0, col: 1 }, direction: 'across', view: { scale: 1, x: 0, y: 0, whole: false, single: false, chosen: false, width: 390, height: 500, cell: 56, stride: 60, dpr: 2, pageTop: 0, pageHeight: 0 } } as const;
const SETTINGS = ['wordsparrow.theme', 'wordsparrow.strongContrast', 'wordsparrow.largeText', 'wordsparrow.thumbKeys', 'wordsparrow.reducedMotion', 'wordsparrow.vibration', 'bliss.sound', 'bliss.skipFilled', 'wordsparrow.audience'];

// Each tab runs its own copy of the modules, over the storage they share.
async function openTab() {
  vi.resetModules();
  const [session, solo, home, authored, signIn, survey, codes, audience, played, forget, places] = await Promise.all([
    import('@/infrastructure/session/localStorageSession'),
    import('@/infrastructure/session/localStorageSolo'),
    import('@/infrastructure/session/localStorageHome'),
    import('@/infrastructure/session/localStorageAuthored'),
    import('@/infrastructure/session/localStorageSignIn'),
    import('@/infrastructure/session/localStorageSurveyAnon'),
    import('@/infrastructure/session/sessionStorageLobbyJoinCode'),
    import('@/infrastructure/analytics/localStorageAudience'),
    import('@/infrastructure/session/localStoragePlayed'),
    import('@/infrastructure/session/forgetPlayer'),
    import('@/infrastructure/session/sessionStorageGridPlace'),
  ]);
  const reload = vi.fn();
  const [sessionId, id] = [forget.openPage(reload), session.getOrCreateSessionId];
  const client = {
    changes: vi.fn<ProgressSyncClient['changes']>().mockResolvedValue({ items: [], hasMore: false }),
    push: vi.fn<ProgressSyncClient['push']>().mockResolvedValue({ kind: 'ok', updatedAt: '2026-12-30T10:00:00Z' }),
  } satisfies ProgressSyncClient;
  const sync = createProgressSyncService({
    client,
    blobStore: { loadPayload: solo.loadSoloPayload, replacePayload: solo.replaceSoloPayload, listPuzzleIds: solo.listSoloPuzzleIds },
    getSessionId: id,
    stateStore: { load: solo.loadSoloSyncState, save: solo.saveSoloSyncState },
    debounceMs: 0,
    delay: () => Promise.resolve(),
  });
  return { ...session, ...solo, ...played, ...forget, home: home.localStorageHome, authored: authored.localStorageAuthored, signIn: signIn.localStorageSignIn, survey: survey.surveyAnonRatedStore, places: places.sessionStorageGridPlace, codes: codes.sessionStorageLobbyJoinCodeStash, days: audience.localStorageDaysPlayed, reload, sessionId, id, client, sync };
}

function leaveEverything(tab: Awaited<ReturnType<typeof openTab>>) {
  tab.setPseudonym('Mésange 12');
  tab.getOrCreateSessionSecret();
  tab.saveSoloLetter(tab.id(), GRID, 0, 1, 'B');
  tab.revealSoloLetters(tab.id(), GRID, [{ row: 0, column: 0, letter: 'A' }]);
  tab.saveSoloElapsed(tab.id(), GRID, 90);
  tab.saveSoloSyncState(tab.id(), { userId: 'erased', bases: {}, toUpload: [GRID] });
  tab.home.remember({ player: 'erased', subscriber: true, received: [{ id: 'r-1', width: 9, height: 9, total: 40 }] });
  tab.rememberPlayed(GRID);
  tab.authored.save('erased', { entries: [{ word: 'MOT', clue: 'Définition' }], open: { word: '', clue: '' } });
  tab.signIn.remember('Mésange 12');
  tab.survey.add('item-1');
  tab.codes.stash('lobby-1' as LobbyId, 'ABCD');
  tab.days.save(['2026-12-30']);
  tab.places.keep(GRID, PLACE);
}
const report = () => localStorage.setItem(reportGuardKey({ clueText: 'Définition', puzzleId: GRID }), '2026-12-30');
const storedKeys = () => Object.keys(localStorage).sort();

beforeEach(() => {
  localStorage.clear();
  sessionStorage.clear();
});

describe('forgetPlayer', () => {
  it('leaves only the settings, the objection to the measurement and a new session', async () => {
    for (const key of SETTINGS) localStorage.setItem(key, 'off');
    const tab = await openTab();
    leaveEverything(tab);
    report();
    expect(tab.isSoloGridHelped(tab.id(), GRID)).toBe(true);

    tab.forgetPlayer();

    expect(storedKeys()).toEqual([...SETTINGS, 'bliss.session.id'].sort());
    for (const key of SETTINGS) expect(localStorage.getItem(key)).toBe('off');
    expect(tab.id()).not.toBe(tab.sessionId);
    expect(sessionStorage).toHaveLength(0);
  });

  it('keeps nothing this page still writes before it is loaded again', async () => {
    const tab = await openTab();
    tab.forgetPlayer();
    leaveEverything(tab);
    expect(storedKeys()).toEqual(['bliss.session.id']);
    expect(tab.reload).not.toHaveBeenCalled();
  });

  it('sends nothing of the erased player to the next account', async () => {
    const before = await openTab();
    leaveEverything(before);
    before.forgetPlayer();

    const after = await openTab();
    after.sync.setAccount('next');
    await after.sync.sync();
    expect(after.client.changes).toHaveBeenCalled();
    expect(after.client.push).not.toHaveBeenCalled();
    expect(after.listSoloPuzzleIds(after.id())).toEqual([]);
  });

  it('stops a sync under way: what it receives is not kept, what it had left to send is not sent', async () => {
    const tab = await openTab();
    leaveEverything(tab);
    let answer: (page: Awaited<ReturnType<ProgressSyncClient['changes']>>) => void = () => {};
    tab.client.changes.mockReturnValue(new Promise((resolve) => { answer = resolve; }));
    tab.sync.setAccount('erased');
    const syncing = tab.sync.sync();
    await vi.waitFor(() => expect(tab.client.changes).toHaveBeenCalled());

    tab.forgetPlayer();
    answer({ items: [{ puzzleId: 'grid-2', payload: { entries: [{ r: 0, c: 0, l: 'A' }], lockedCells: [] }, updatedAt: '2026-12-30T09:00:00Z' }], hasMore: false });
    await syncing;

    expect(tab.client.push).not.toHaveBeenCalled();
    expect(storedKeys()).toEqual(['bliss.session.id']);
  });
});

describe('another tab open on a grid', () => {
  it('neither writes its grid back nor uploads it, even before it learns of the erasure', async () => {
    const other = await openTab();
    leaveEverything(other);
    const erasing = await openTab();
    expect(erasing.sessionId).toBe(other.sessionId);
    erasing.forgetPlayer();

    leaveEverything(other);
    other.sync.setAccount('next');
    other.sync.schedulePush(GRID);
    await other.sync.sync();
    other.sync.flushPending();

    expect(storedKeys()).toEqual(['bliss.session.id']);
    expect(other.client.push.mock.calls.filter(([, payload]) => (payload.entries as unknown[]).length > 0)).toEqual([]);
  });

  it('is loaded again once, and drops a letter that landed meanwhile', async () => {
    const other = await openTab();
    leaveEverything(other);
    const erasing = await openTab();
    erasing.forgetPlayer();
    localStorage.setItem(`bliss.solo.grid.${other.sessionId}.${GRID}`, '{"e":[0,0,"A"]}');
    localStorage.setItem(`wordsparrow.lastPlayed.${other.sessionId}`, '{"grid-1":1}');
    report();

    window.dispatchEvent(new StorageEvent('storage', { key: 'bliss.session.id' }));
    window.dispatchEvent(new StorageEvent('storage', { key: 'bliss.session.id' }));

    other.places.keep(GRID, PLACE);
    expect(sessionStorage).toHaveLength(0);
    expect(other.reload).toHaveBeenCalledOnce();
    expect(erasing.reload).not.toHaveBeenCalled();
    expect(storedKeys()).toEqual(['bliss.session.id']);
  });
});

it('a page that wakes after an erasure leaves the times the next session has kept', async () => {
  const asleep = await openTab();
  (await openTab()).forgetPlayer();
  const next = await openTab();
  next.rememberPlayed(GRID);
  document.dispatchEvent(new Event('visibilitychange'));
  expect(asleep.reload).toHaveBeenCalledOnce();
  expect(next.lastPlayed(GRID)).not.toBeNull();
});

it('a page whose storage is cleared goes on keeping its letters, and another one is loaded again when shown', async () => {
  const [playing, other] = [await openTab(), await openTab()];
  localStorage.clear();
  playing.saveSoloLetter(playing.id(), GRID, 0, 0, 'A');
  other.saveSoloLetter(other.id(), GRID, 0, 1, 'B');
  document.dispatchEvent(new Event('visibilitychange'));
  expect([playing.reload, other.reload].map((reload) => reload.mock.calls.length)).toEqual([0, 1]);
  const next = await openTab();
  expect(next.loadSoloEntries(next.id(), GRID)).toEqual([{ row: 0, column: 0, letter: 'A' }]);
});

it('forgets the place in the grid once the player is known to have signed out, not at each visit of a guest', async () => {
  const tab = await openTab();
  tab.signIn.remember(null);
  tab.places.keep(GRID, PLACE);
  tab.signIn.remember(null);
  tab.signIn.remember('Mésange 12');
  expect(tab.places.read(GRID)).toEqual(PLACE);
  tab.signIn.remember(null);
  expect(tab.places.read(GRID)).toBeNull();
});

it('a page keeps its session, and its next letters, when the storage refuses for a moment', async () => {
  const tab = await openTab();
  const refused = vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => { throw new Error('denied'); });
  expect(tab.id()).toBe(tab.sessionId);
  refused.mockRestore();
  tab.saveSoloLetter(tab.id(), GRID, 0, 0, 'A');
  expect(tab.loadSoloEntries(tab.sessionId, GRID)).toHaveLength(1);
});

it('a page restored from the history after the erasure is loaded again', async () => {
  const tab = await openTab();
  tab.forgetPlayer();
  window.dispatchEvent(new PageTransitionEvent('pageshow', { persisted: true }));
  expect(tab.reload).toHaveBeenCalledOnce();
});
