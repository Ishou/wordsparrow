export const AMBIENCES = ['matin', 'apresMidi', 'soir', 'nuit'] as const;
export type Ambience = (typeof AMBIENCES)[number];

type Shades = { readonly day: string; readonly matin?: string; readonly soir?: string; readonly nuit?: string };
/** `day` is the afternoon and every ambience that is not named; `strong` is « Contraste renforcé », where a shade left out keeps the usual one. */
export type Role = Shades & { readonly strong?: Partial<Shades> };

const INK = '#14402F';
const CREAM = '#FFF8E6';
const PAPER = '#FFFDF6';
const ROSE = '#C22F5D';
const POLLEN = '#FFC233';

/** The colour a role has, as the page shows it. */
export function colourOf(role: Role, ambience: Ambience, strongContrast = false): string {
  const shade = ambience === 'apresMidi' ? 'day' : ambience;
  const usual = role[shade];
  if (!strongContrast) return usual ?? role.day;
  return role.strong?.[shade] ?? usual ?? role.strong?.day ?? role.day;
}

const CONDITION = { matin: '_matin', soir: '_soir', nuit: '_dark' } as const;

/** The same for Panda. Every ambience is written again under the stronger contrast: a plain `_soir` would win over it. */
export function tokenOf(role: Role): { value: Record<string, string | Record<string, string>> } {
  const named = (['matin', 'soir', 'nuit'] as const).filter((shade) => role[shade] !== undefined || role.strong?.[shade] !== undefined);
  const shades = (strong: boolean) => ({ base: colourOf(role, 'apresMidi', strong), ...Object.fromEntries(named.map((shade) => [CONDITION[shade], colourOf(role, shade, strong)])) });
  return { value: role.strong ? { ...shades(false), _strongContrast: shades(true) } : shades(false) };
}

const surface: Role = { day: PAPER, nuit: '#1C5145', strong: { nuit: '#0C332C' } };
const surfaceSoft: Role = { day: '#F3EAD3', nuit: '#123F37', strong: { nuit: '#08211D' } };
const text: Role = { day: INK, nuit: '#FFF6E0' };
const textMuted: Role = { day: '#3B5839', soir: '#2A4A34', nuit: '#CBE3D6', strong: { day: INK, soir: '#2F0A20', nuit: '#FFF6E0' } };
const line: Role = { day: '#E4DCC6', nuit: '#35705F', strong: { day: '#5F7A62', nuit: '#9CC4B2' } };
const action: Role = { day: ROSE, nuit: '#FF9DB4', strong: { day: '#8E1D45', nuit: '#FFD0DA' } };
const actionSoft: Role = { day: '#FFD9E0', nuit: '#7A2F52', strong: { nuit: '#561839' } };
const check: Role = { day: '#1F6F52', nuit: '#A6E2C2', strong: { day: INK } };
const tileGreen: Role = { day: '#CDE8CC', nuit: '#2A6657', strong: { nuit: '#174E42' } };
const onTileGreen: Role = { day: '#1B4F3B', nuit: '#D3F0DE' };
const tileSand: Role = { day: '#F1E6C8', nuit: '#3F5A44', strong: { nuit: '#2C4030' } };
const onTileSand: Role = { day: '#4C4320', nuit: '#F1EACB' };
const markerSoft: Role = { day: '#FFE29A' };
const sky: Role = { day: '#BFE0B8', matin: '#FBD5DB', soir: '#F39AAB', nuit: '#0E3A33' };
const pageTop: Role = { ...sky, soir: '#F9B9BE' };
const pageBottom: Role = { day: '#D9EDCB', matin: '#E4EFD6', soir: '#F9B9BE', nuit: '#14493F' };

/** Every colour of the site, by what it is for (ADR-0138). A screen asks for one of these and never writes its own. */
export const ROLES = {
  surface, surfaceSoft, text, textMuted, line, action, actionSoft, check, markerSoft,
  onAction: { day: '#FFFFFF', nuit: '#4A0F2A' },
  onActionSoft: { day: '#7A1E40', nuit: '#FFE1E8', strong: { day: '#5E0F2E' } },
  onCheck: { day: PAPER, nuit: '#0C332C' },
  marker: { day: POLLEN },
  onMarker: { day: '#3A2F08' },
  onMarkerSoft: { day: '#4A3300' },
  danger: { day: '#A8301A', nuit: '#FFB09B', strong: { day: '#7E2010', nuit: '#FFC9BA' } },
  dangerSoft: { day: '#FFDCCB', nuit: '#5A2B2B', strong: { nuit: '#4A1F20' } },
  focus: { day: '#12392B', soir: '#2F0A20', nuit: POLLEN },
  modeMulti: { day: '#5B3F86' },
  modeCustom: { day: '#1F6F52' },
  avatar: { day: '#F9A9BA' },
  onAvatar: { day: '#6E1236' },
  statusOnline: { day: '#2A7A54', nuit: '#8FD3B0' },
  statusIdle: { day: '#96610A', nuit: POLLEN },
  statusLost: { day: '#6F7A6C', nuit: '#A9BDB2' },
  scrim: { day: 'rgba(6,30,24,0.5)', nuit: 'rgba(1,14,12,0.65)' },

  // The main button is a ticket, the others are plain sheets: `button` lies on a card.
  ticket: { day: ROSE, nuit: '#FFF6E0', strong: { day: '#8E1D45' } },
  onTicket: { day: '#FFFFFF', nuit: '#A3224E', strong: { nuit: '#7E0F3A' } },
  ticketEdge: { day: '#F2799A', nuit: '#FFFFFF' },
  ticketDots: { day: '#F59AB2', nuit: '#D9879F' },
  button: { day: '#FBE9CF', nuit: '#2A6657', strong: { nuit: '#174E42' } },
  buttonEdge: { day: '#FFFFFF', nuit: '#4F8F7B' },

  // One pastel per kind of settings row, then the state of a subscription or a receipt.
  tileRose: { day: '#FBCBD5', nuit: '#7A2F52' }, onTileRose: { day: '#7A1E40', nuit: '#FFD3DD' },
  tileSky: { day: '#CFE6E6', nuit: '#24565F' }, onTileSky: { day: '#174650', nuit: '#CDEBEF' },
  tileGold: { day: '#FFE3A0', nuit: '#6B5316', strong: { nuit: '#4A3A0E' } }, onTileGold: { day: '#5E3B00', nuit: '#FFE9B5', strong: { day: '#4A2E00' } },
  tileGreen, onTileGreen, tileSand, onTileSand,
  pillGood: tileGreen, onPillGood: onTileGreen, pillMuted: tileSand, onPillMuted: onTileSand,

  // Small pictures: a grid on a choice, the letters of an option, a grid in a list.
  drawnClue: { day: '#17503C', nuit: '#7FC2A3' }, drawnEdge: { day: '#5F7A62', nuit: '#9CC4B2' },
  sample: { day: PAPER }, sampleEdge: { day: '#D9CFB4' }, sampleFound: { day: '#CDEBD0' }, sampleFoundEdge: { day: '#2A7A54' }, onSample: { day: INK },
  thumbLetter: { day: '#D93F6C', nuit: '#FF9DB4' }, thumbEmpty: { day: '#EFE6CC', nuit: '#0F3B33' }, thumbShared: { day: '#9C82D0' },

  // The sun by its height, the moon and the stars: each keeps its hour.
  sunLow: { day: '#E8465A' }, sunLowHalo: { day: '#FF9A9C' }, sunHigh: { day: '#F6C75A' }, sunRays: { day: '#E0A62C' }, sunSetting: { day: '#F4693C' },
  moon: { day: '#F3E6C4' }, moonFace: { day: '#17493F' }, star: { day: '#F3E6C4' },

  // Older names, still asked for.
  jade: { day: '#D3E8D0', nuit: '#2A6657', strong: { nuit: '#174E42' } },
  jadeInk: text,
  onJadeInk: { day: PAPER, nuit: '#0C332C' },
  sable: surfaceSoft,
  sableHover: { day: '#E8DDBF', nuit: '#0C332C' },
  khaki: textMuted,
  or: { day: '#E0A62C', nuit: POLLEN },
  sakura: { day: '#D93F6C', nuit: '#FF9DB4' },
  sakuraDark: action,
  sakuraRose: { day: '#C22F5D', soir: '#8E1D45', nuit: '#FF9DB4' },
  sakuraBlush: actionSoft,
  navAccent: action,
  eyebrow: { day: '#5A3E00', nuit: '#CBE3D6' },
  contentInk: textMuted,
  hairline: line,
  hintErrorBg: { day: '#FFEAEE', nuit: '#5E2440' },
  card: surface,
  surfaceFloating: { day: PAPER, nuit: '#2A6657', strong: { nuit: '#0C332C' } },
  keyEdge: { day: 'rgba(3,34,27,0.32)', nuit: 'rgba(0,14,13,0.55)' },
  glass: { day: 'rgba(255,253,246,0.72)', nuit: 'rgba(28,81,69,0.8)' },
  glassSoft: { day: 'rgba(255,253,246,0.6)', nuit: 'rgba(28,81,69,0.65)' },
  glassHover: { day: 'rgba(255,253,246,0.88)', nuit: 'rgba(42,102,87,0.9)' },
  glassBorder: { day: 'rgba(255,253,246,0.8)', nuit: 'rgba(255,246,224,0.16)' },
  skeletonJade: { day: '#C9DFBE', nuit: '#1C5145' },
  skeletonDeep: { day: '#B4D0AC', nuit: '#2A6657' },
  skeletonOnCard: { day: '#EAE3CF', nuit: '#2A6657' },

  // The grid keeps its light paper at night: the letters are what is looked at.
  cell: { day: PAPER, nuit: '#FBF3DD', strong: { nuit: PAPER } },
  cellEdge: { day: '#2A7A54', strong: { day: INK, nuit: INK } },
  cellSolved: { day: '#B9E2C0' },
  cellSolvedEdge: { day: '#2A7A54', strong: { day: INK } },
  cellWrong: { day: '#FFDCCB' },
  cellWrongEdge: { day: '#B4482B', strong: { day: '#7E2010' } },
  cellWrongInk: { day: '#A8301A', strong: { day: '#7E2010' } },
  leaf: { day: '#14603F', strong: { day: INK } },
  arrow: { day: '#8A5200', strong: { day: '#5A3600' } },
  arrowOnSeat: { day: '#7A5400', strong: { day: '#5A3600' } },
  clueSurface: { day: '#17503C', strong: { day: '#0F3A2B' } },
  clueSurfaceDone: { day: '#BFE6C8', strong: { day: '#DDF3DF' } },
  clueText: { day: CREAM, strong: { day: '#FFFFFF' } },
  authorClue: { day: '#7556A8', strong: { day: '#5F4197' } },
  authorClueDone: { day: '#DDD0F2', strong: { day: '#EAE1F8' } },
  authorInk: { day: '#3D2E63' },
  seat0: { day: '#86C552' },
  seat1: { day: '#FFE066' },
  seat2: { day: '#6FBDEB' },
  seat3: { day: '#E3A0F5' },
  seat4: { day: '#FF9F6E' },
  seat5: { day: '#A2F0D2' },
  seat6: { day: '#C3C6E6' },
  seat7: { day: '#D9B98A' },
  onSeat: { day: '#214B40', strong: { day: '#0F2A22' } },
  seatRing: { day: '#A13659', strong: { day: '#7A2444' } },

  skyTop: sky, skyMid: sky, skyBottom: sky,
  pageTop, pageBottom,
  heroTop: pageTop, heroBottom: pageBottom, heroFlat: pageBottom,
  skyText: { day: '#12392B', soir: '#2F0A20', nuit: '#FFF6E0' },
  skyAccent: { day: '#A3224E', soir: '#7E0F3A', nuit: '#FF9DB4', strong: { day: '#7E0F3A', matin: '#7E0F3A', soir: '#4E0622', nuit: '#FFD0DA' } },
  skyTextFeather: { day: '#256A4D', soir: '#661D42', nuit: '#C4DBBB' },
  skyAccentFeather: { day: '#CB3763', soir: '#A62553', nuit: '#FFCBD6' },
  skyAction: { day: ROSE, soir: '#7E1A40', nuit: '#FFF6E0', strong: { day: '#8E1D45', soir: '#6E1236' } },
  onSkyAction: { day: '#FFFFFF', nuit: '#A3224E', strong: { nuit: '#7E0F3A' } },

  // The dark sheets under the scene: headings and links lie on them.
  ground: { day: '#1F6A50', soir: '#6B2047', nuit: '#0C332C', strong: { day: '#185540' } },
  groundMid: { day: '#185540', soir: '#561839', nuit: '#0A2A24', strong: { day: '#114334' } },
  groundDeep: { day: '#114334', soir: '#43122D', nuit: '#08211D' },
  groundText: { day: CREAM },
  groundFocus: { day: POLLEN },

  // Sheets: the light edge, and what they cast on the sheet behind.
  sheetEdge: { day: '#FFFFFF', nuit: '#46866F' },
  shade: { day: 'rgba(4,38,31,0.36)', nuit: 'rgba(0,14,13,0.5)' },
  controlLine: { day: '#5F7A62', nuit: '#9CC4B2', strong: { day: INK, nuit: '#FFF6E0' } },
  dayTile: { day: '#E6F2DC', nuit: '#2A6657', strong: { nuit: '#174E42' } },

  board: { day: '#51A277', matin: '#74B588', soir: '#A03863', nuit: '#0A2A24' },
  cellShade: { day: 'rgba(3,34,27,0.5)' },
  cellInk: { day: INK },
  cellWord: { day: '#FFE4EA' },
  cellAction: { day: ROSE, strong: { day: '#8E1D45' } },
  cellActionEdge: { day: '#8E1D45' },
  onCellAction: { day: '#FFFFFF' },
  cellGiven: { day: '#FFE29A' },
  cellGivenEdge: { day: '#96610A', strong: { day: '#4A3300' } },
  clueInkDone: { day: '#0F3A2B' },
  cellSeam: { day: '#2F6B52', strong: { day: INK } },
  cellWrongFlap: { day: '#FFF1E8' },
  clueSheetEdge: { day: '#3F8A6C', strong: { day: '#0F3A2B' } },
  clueLine: { day: '#5FA686', strong: { day: '#FFFFFF' } },
  clueCurrent: { day: '#FFD0DA' },
  onClueCurrent: { day: '#5E0F2E' },

  // The card a finished grid opens into: the sky of its back leaf, the board of its floor and the edge of that floor.
  popSky: { day: '#F7A6B8', soir: '#F58F78', nuit: '#2C5A66' },
  popBoard: { day: '#2F8A68', nuit: '#174B3F' },
  popSlot: { day: '#0F4A37', nuit: '#2A6657' },
  popLip: { day: '#D9C9A0', nuit: '#0A2A24' },

  // The garden: drawings only, but words may cross the sky and its hills.
  sceneHalo: { day: '#CCE7C2', matin: '#FCE2E2', soir: '#F7B0B8', nuit: '#12403A' },
  sceneSun: { day: '#F6C75A', matin: '#E8465A', soir: '#F4693C', nuit: '#F3E6C4' },
  sceneSunEdge: { day: '#FFE9AE', matin: '#FF9A9C', soir: '#FFA47C', nuit: '#FFFFFF' },
  sceneMist: { day: '#E6EED8', matin: '#F8F8E9', soir: '#FBCACC', nuit: '#2B6E5E' },
  sceneHillFar: { day: '#ABD6A4', matin: '#D6E9C5', soir: '#E07B95', nuit: '#14493F', strong: { soir: '#EE98AD' } },
  sceneHillMid: { day: '#9CCE95', matin: '#C4E0B1', soir: '#D86F8E', nuit: '#195548', strong: { soir: '#EA91A7' } },
  sceneHill: { day: '#51A277', matin: '#74B588', soir: '#A03863', nuit: '#174E42' },
  sceneBank: { day: '#2B7F5E', matin: '#35896A', soir: '#7C2850', nuit: '#124237' },
  sceneWater: { day: '#A9DDCB', matin: '#C9EBDD', soir: '#F6A9A8', nuit: '#2F7F6C' },
  sceneSand: { day: '#FBF1D2', matin: '#FFF3DE', soir: '#FFD9C2', nuit: '#8FBFA2' },
  sceneStone: { day: '#DDE6D2', soir: '#B98A9A', nuit: '#5E8F80' },
  sceneBark: { day: '#4F2140', soir: '#3A1530', nuit: '#7A3C5C' },
  sceneBarkEdge: { day: '#A56C88', soir: '#C46A88', nuit: '#C98BA3' },
  scenePine: { day: '#1B6048', matin: '#1F6A50', soir: '#1D5A48', nuit: '#25705A' },
  scenePineEdge: { day: '#3F9068', matin: '#4E9E6E', soir: '#3B8464', nuit: '#4C9A7B' },
  sceneRoof: { day: '#17503D', soir: '#1D5A48', nuit: '#2D7864' },
  sceneWall: { day: '#FFFBF0', soir: '#FFD48A', nuit: '#FFD27A' },
  sceneShade: { day: 'rgba(6,51,43,0.3)', matin: 'rgba(11,59,51,0.24)', soir: 'rgba(58,15,43,0.34)', nuit: 'rgba(1,16,13,0.5)' },
} satisfies Record<string, Role>;

/** The names of the first design system, still read by the pages of the survey and the reports. */
const OLD_NAMES = {
  bg: 'pageBottom', surface: 'surface', surfaceMuted: 'surfaceSoft', surfaceElevated: 'surfaceSoft', progressTrackPending: 'line',
  fg: 'text', fgMuted: 'textMuted', border: 'line', gridLine: 'line', muted: 'line',
  accent: 'check', accentBg: 'jade', secondaryAccent: 'statusIdle', secondaryText: 'eyebrow', success: 'check', successBg: 'jade',
  error: 'danger', errorBg: 'dangerSoft', errorText: 'danger', onAccent: 'onCheck', focusRing: 'focus',
  metaSuggestedBg: 'surfaceSoft', metaSuggestedLine: 'line', metaSuggestedText: 'eyebrow',
  metaModifiedBg: 'markerSoft', metaModifiedLine: 'marker', metaModifiedText: 'onMarkerSoft',
  metaSavedBg: 'jade', metaSavedLine: 'check', metaSavedText: 'text',
} satisfies Record<string, keyof typeof ROLES>;

/** `semanticTokens.colors` of `panda.config.ts`. */
export const paperColours = {
  ws: Object.fromEntries(Object.entries(ROLES).map(([name, role]) => [name, tokenOf(role)])),
  ...Object.fromEntries(Object.entries(OLD_NAMES).map(([name, role]) => [name, { value: `{colors.ws.${role}}` }])),
};
