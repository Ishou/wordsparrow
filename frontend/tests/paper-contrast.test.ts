import { describe, expect, test } from 'vitest';
import { PAPER_LIGHT } from '@/design-system/look/paperLight';
import { pictureHoursCss } from '@/design-system/look/pictureHours';
import { AMBIENCES, colourOf, ROLES, tokenOf, type Role } from '@/design-system/look/paperRoles';

type Name = keyof typeof ROLES;
type Pairs = Partial<Record<Name, readonly Name[]>>;

const SHEETS = ['surface', 'surfaceSoft', 'surfaceFloating', 'card', 'sable', 'jade', 'dayTile', 'button'] as const;
const PAGE = ['pageTop', 'pageBottom', 'heroTop', 'heroBottom', 'heroFlat'] as const;
const SKY = ['skyTop', 'skyMid', 'skyBottom', 'sceneHalo', 'sceneHillFar', 'sceneHillMid'] as const;
const GROUNDS = ['ground', 'groundMid', 'groundDeep'] as const;
const SEATS = ['seat0', 'seat1', 'seat2', 'seat3', 'seat4', 'seat5', 'seat6', 'seat7'] as const;
const FACES = ['cell', 'cellWord', 'cellSolved', 'cellGiven', 'cellWrong'] as const;

/** Words on what lies behind them: 4.5 to 1, 7 to 1 with the stronger contrast. */
const WORDS: Pairs = {
  text: [...SHEETS, ...PAGE, 'actionSoft', 'sakuraBlush'],
  jadeInk: [...SHEETS, ...PAGE, 'actionSoft', 'sakuraBlush'],
  textMuted: [...SHEETS, ...PAGE, 'skyTop', 'actionSoft'],
  khaki: [...SHEETS, ...PAGE],
  contentInk: ['card', 'surface'],
  eyebrow: ['surface', 'surfaceSoft', 'card'],
  action: ['surface', 'surfaceSoft', 'card', 'hintErrorBg'],
  navAccent: ['surface', 'card'],
  sakuraDark: ['surface', 'surfaceSoft', 'card', 'hintErrorBg'],
  onAction: ['action', 'sakuraDark'],
  onActionSoft: ['actionSoft'],
  check: ['surface', 'surfaceSoft'],
  onCheck: ['check'],
  onJadeInk: ['jadeInk'],
  onMarker: ['marker'],
  onMarkerSoft: ['markerSoft'],
  danger: ['surface', 'surfaceSoft', 'card', 'dangerSoft'],
  skyText: [...SKY, ...PAGE],
  skyAccent: ['skyTop', 'skyMid', 'skyBottom', ...PAGE],
  onSkyAction: ['skyAction'],
  onTicket: ['ticket'],
  groundText: GROUNDS,
  cellInk: FACES,
  onCellAction: ['cellAction'],
  onPillGood: ['pillGood'],
  onPillMuted: ['pillMuted'],
  cellWrongInk: ['cellWrong'],
  onSeat: SEATS,
  clueText: ['clueSurface', 'authorClue'],
  clueInkDone: ['clueSurfaceDone'],
  authorInk: ['authorClueDone'],
  onClueCurrent: ['clueCurrent'],
  onSample: ['sample', 'sampleFound'],
};

/** Rings, lines, icons and large letters: 3 to 1. */
const PARTS: Pairs = {
  focus: [...SHEETS, ...PAGE, ...SKY],
  sakuraRose: [...SHEETS, ...PAGE],
  groundFocus: GROUNDS,
  action: ['actionSoft', 'jade', 'dayTile', 'sakuraBlush'],
  check: ['jade'],
  sakura: ['surface', 'card'],
  controlLine: ['surface', 'surfaceSoft'],
  skyAction: [...SKY, ...PAGE],
  skyTextFeather: ['skyTop', 'skyMid', 'skyBottom', ...PAGE], skyAccentFeather: ['skyTop', 'skyMid', 'skyBottom', ...PAGE],
  ticket: ['surface', 'surfaceSoft'],
  onAvatar: ['avatar'],
  onTileRose: ['tileRose'], onTileSky: ['tileSky'], onTileGold: ['tileGold'], onTileGreen: ['tileGreen'], onTileSand: ['tileSand'],
  drawnClue: ['surface', 'surfaceSoft', 'thumbEmpty'], drawnEdge: ['surface'], sampleFoundEdge: ['sampleFound'],
  thumbLetter: ['thumbEmpty'],
  statusOnline: ['surface', 'surfaceSoft'], statusIdle: ['surface', 'surfaceSoft'], statusLost: ['surface', 'surfaceSoft'],
  cellAction: [...FACES, 'clueCurrent'],
  // The dots of a check lie on any face; an arrow into the word in hand takes the ink of its clue.
  cellSeam: FACES, onClueCurrent: [...FACES, ...SEATS], onSeat: SEATS, cellWrongFlap: ['cellWrongInk'],
  cellSolvedEdge: ['cellSolved'], cellEdge: ['cell', 'cellWrong'], cellWrongEdge: ['cellWrong'], cellGivenEdge: ['cellGiven', 'markerSoft'],
  leaf: ['cellSolved'],
  arrow: FACES, arrowOnSeat: SEATS, seatRing: SEATS,
  clueLine: ['clueSurface'], cell: ['clueSurface', 'authorClue', 'popBoard', 'popSlot'], authorClueDone: ['authorClue'],
};

/** Lines that only have to be seen once the player asks for a stronger contrast. */
const STRONG_PARTS: Pairs = { line: ['surface'], hairline: ['card'] };

/** Nothing is read from these: what they show is said by a word, a shape or a place. */
const NOTHING_TO_READ: readonly Name[] = [
  'modeMulti', 'modeCustom', 'or', 'sableHover', 'scrim', 'glass', 'glassSoft', 'glassHover', 'glassBorder', 'skeletonJade', 'skeletonDeep', 'skeletonOnCard',
  'thumbShared', 'sampleEdge', 'keyEdge', 'clueSheetEdge',
  'sunLow', 'sunLowHalo', 'sunHigh', 'sunRays', 'sunSetting', 'moon', 'moonFace', 'star',
  'popSky', 'popLip', 'ticketEdge', 'ticketDots', 'buttonEdge', 'sheetEdge', 'shade', 'board', 'cellShade', 'cellActionEdge', 'sceneSun', 'sceneSunEdge', 'sceneMist', 'sceneHill', 'sceneBank', 'sceneWater', 'sceneSand', 'sceneStone',
  'sceneBark', 'sceneBarkEdge', 'scenePine', 'scenePineEdge', 'sceneRoof', 'sceneWall', 'sceneShade',
];

const luminance = (hex: string) => [1, 3, 5].map((at) => parseInt(hex.slice(at, at + 2), 16) / 255)
  .map((part) => (part <= 0.04045 ? part / 12.92 : ((part + 0.055) / 1.055) ** 2.4)).reduce((sum, part, i) => sum + part * [0.2126, 0.7152, 0.0722][i]!, 0);
const contrast = (one: string, other: string) => {
  const [light, dark] = [luminance(one), luminance(other)].sort((a, b) => b - a) as [number, number];
  return (light + 0.05) / (dark + 0.05);
};
const roles: Record<Name, Role> = ROLES;
const list = (pairs: Pairs) => Object.entries(pairs).flatMap(([front, backs]) => backs.map((back) => [front as Name, back] as const));

describe.each(AMBIENCES)('%s', (ambience) => {
  describe.each([false, true])('stronger contrast: %s', (strong) => {
    const of = (name: Name) => colourOf(roles[name], ambience, strong);
    const tooClose = (pairs: Pairs, floor: number) => list(pairs)
      .map(([front, back]) => ({ pair: `${front} on ${back}`, ratio: contrast(of(front), of(back)) }))
      .filter(({ ratio }) => ratio < floor).map(({ pair, ratio }) => `${pair}: ${ratio.toFixed(2)}`);

    test('words read on every ground they lie on', () => expect(tooClose(WORDS, strong ? 7 : 4.5)).toEqual([]));
    test('rings, lines and icons are seen', () => expect(tooClose(PARTS, 3)).toEqual([]));
    test('lines show once asked for', () => expect(strong ? tooClose(STRONG_PARTS, 3) : []).toEqual([]));
    test('the track of how far a grid is shows on the sky and on a card, by its line or by its own colour', () => {
      for (const ground of ['skyTop', 'surface'] as const) expect(Math.max(contrast(of('controlLine'), of('cell')), contrast(of('cell'), of(ground)))).toBeGreaterThan(3);
    });
    test('the white picture of a kind of game is seen on its colour', () => {
      for (const mode of ['modeMulti', 'modeCustom'] as const) expect(contrast('#FFFFFF', of(mode))).toBeGreaterThan(3);
    });
    test('the clue of a word its author chose is lighter than the others, and not only another hue', () => {
      expect(contrast(of('authorClue'), of('clueSurface'))).toBeGreaterThan(1.6);
    });
  });
});

test('no role is left out of these lists', () => {
  const met = new Set<string>([...[WORDS, PARTS, STRONG_PARTS].flatMap(list).flat(), ...NOTHING_TO_READ]);
  expect(Object.keys(ROLES).filter((name) => !met.has(name))).toEqual([]);
});

test('a picture of an hour has the sky, the sun and the light of that hour', () => {
  for (const hour of AMBIENCES) {
    expect(pictureHoursCss[`[data-picture-hour=${hour}]`]).toMatchObject({ ...PAPER_LIGHT[hour], '--colors-ws-sky-top': colourOf(ROLES.skyTop, hour), '--colors-ws-scene-sun': colourOf(ROLES.sceneSun, hour) });
  }
});

test('an ambience without a colour of its own takes the one of the day', () => {
  const role = { day: '#111111', soir: '#222222' };
  expect(AMBIENCES.map((ambience) => colourOf(role, ambience))).toEqual(['#111111', '#111111', '#222222', '#111111']);
  expect(tokenOf(role)).toEqual({ value: { base: '#111111', _soir: '#222222' } });
});

test('the stronger contrast is written again for each ambience, which would win over it otherwise', () => {
  const role = { day: '#111111', soir: '#222222', strong: { day: '#000000', nuit: '#FFFFFF' } };
  expect(tokenOf(role).value).toEqual({ base: '#111111', _soir: '#222222', _dark: '#111111', _strongContrast: { base: '#000000', _soir: '#222222', _dark: '#FFFFFF' } });
  expect(colourOf(role, 'matin', true)).toBe('#000000');
});
