import { css } from 'styled-system/css';

// `--n` whole cards and a bit of the next, whatever the width of the window: the scroller of the page is the container.
export const GAP = 12;
export const section = css({ minWidth: 0, display: 'flex', flexDirection: 'column' });
export const book = css({ lg: { flex: 1, position: 'relative', display: 'flex', flexDirection: 'column', padding: '6px 20px', borderRadius: 'wsCard', bg: 'ws.surface', boxShadow: 'wsCard' } });
export const list = css({
  '--n': '1', '--peek': '0.45', '--pad': 'calc((100cqw - min(100cqw, 604px)) / 2 + 19px)', '--card': 'calc((100cqw - var(--pad) - var(--n) * 12px) / (var(--n) + var(--peek)))',
  // Room for « 63 %, aujourd’hui » on one line: a fourth line of words would push the page down.
  '@media (min-width: 360px)': { '--n': '2', '--peek': '0.3' }, '@media (min-width: 390px)': { '--peek': '0.45' },
  '@media (min-width: 540px)': { '--n': '3', '--peek': '0.3' }, '@media (min-width: 768px)': { '--n': '4' },
  listStyle: 'none', display: 'flex', gap: '12px', margin: '-4px calc(-1 * var(--pad)) -26px', padding: '4px var(--pad) 26px', scrollPaddingInline: 'var(--pad)',
  overflowX: 'auto', overscrollBehaviorX: 'contain', scrollSnapType: 'x proximity', scrollbarWidth: 'thin', '@media (pointer: coarse)': { scrollbarWidth: 'none' },
  // Two cards fill the width: a third must not narrow them.
  '&[data-steady] > li': { flex: '0 0 max(var(--card), calc((100cqw - 2 * var(--pad) - (var(--drawn) - 1) * 12px) / var(--drawn)))', lg: { flex: '1 0 auto' } },
  lg: { flex: 1, flexDirection: 'column', gap: 0, margin: 0, padding: 0, overflow: 'visible' },
});
export const item = css({
  display: 'grid', flex: '1 0 var(--card)', minWidth: 0, scrollSnapAlign: 'start',
  lg: { flex: '1 0 auto', minHeight: '70px', maxHeight: '6em', '&:not(:first-child)': { borderTop: '1px solid token(colors.ws.line)' }, '&[data-beyond]': { display: 'none' } },
});
export const phoneOnly = css({ lg: { display: 'none!' } });
export const srOnly = css({ srOnly: true });
const base = css.raw({
  '--veil': 'token(colors.ws.action)', boxSizing: 'border-box', minWidth: 0, display: 'flex', flexDirection: 'column', gap: '10px', padding: '8px 8px 14px', border: 0, borderRadius: 'wsCard',
  bg: 'ws.surface', color: 'ws.text', boxShadow: 'wsCard', fontFamily: 'wsUi', textAlign: 'left', textDecoration: 'none',
  '&:is(button)': { cursor: 'pointer' },
  lg: { '--veil-inset': '3px -10px', '--veil-radius': 'token(radii.wsRow)', borderRadius: 'wsRow', flexDirection: 'row', alignItems: 'center', gap: '14px', padding: 0, bg: 'transparent', boxShadow: 'none', '&:active:not(:disabled)': { scale: '1' } },
});
export const card = css(base);
// Alone, it lies down: as wide as the page, it would be a large empty square.
export const alone = css(base, { flexDirection: 'row', alignItems: 'center', gap: '14px', padding: '8px' });
const artBase = css.raw({ flex: 'none', display: 'flex', alignItems: 'center', justifyContent: 'center', height: '116px', borderRadius: 'wsPictureLarge', lg: { width: '48px', height: '48px', bg: 'transparent' } });
export const art = css(artBase);
export const artAlone = css(artBase, { width: '116px' });
export const rose = css({ bg: 'color-mix(in srgb, token(colors.ws.actionSoft) 55%, token(colors.ws.surface))' });
export const violet = css({ bg: 'color-mix(in srgb, token(colors.ws.thumbShared) 26%, token(colors.ws.surface))' });
/** Paler; the words say why. */
export const gone = css({ '& > span': { opacity: 0.35, filter: 'grayscale(1)' } });
export const picture = css({ flex: 'none', width: '84px', height: '84px', '& > svg': { width: '100%', height: '100%', display: 'block' }, lg: { scale: '0.5714' } });
// Three lines, so that every card is as tall as the others and the row never changes height.
const wordsBase = css.raw({ flex: 1, minWidth: 0, minHeight: '56px', paddingInline: '4px', '@media (max-width: 389px)': { paddingInline: '2px' }, lg: { minHeight: 0, paddingInline: 0 } });
export const words = css(wordsBase);
export const wordsAlone = css(wordsBase, { minHeight: 0 });
export const name = css({ fontSize: '15px', fontWeight: 'black', lineHeight: '19px', overflowWrap: 'anywhere', lineClamp: 2 });
export const detail = css({ display: 'block', fontSize: '13px', fontWeight: 'bold', lineHeight: '18px', overflowWrap: 'anywhere', color: 'ws.textMuted' });
export const caret = css({ display: 'none', lg: { display: 'block', flex: 'none' } });
export const endTile = css(base, { justifyContent: 'center', alignItems: 'center', height: '100%', gap: '8px', fontSize: '15px', fontWeight: 'black' });
export const place = css(base, { justifyContent: 'center', gap: '2px', padding: '8px 10px', fontSize: '13px', fontWeight: 'bold', lineHeight: '17px', color: 'ws.textMuted', lg: { justifyContent: 'space-between', padding: 0, fontSize: '15px' }, '& > button': { alignSelf: 'flex-start', marginLeft: '-8px', lg: { alignSelf: 'center' } } });

// Under « Voir les N », the top of a line that is a drawing.
export const cut = css({ display: 'none', lg: { display: 'flex', flex: '0.8 1 56px', minHeight: 0, overflow: 'hidden', color: 'ws.text', fontFamily: 'wsUi', alignItems: 'flex-start', gap: '14px', paddingTop: '11px', borderTop: '1px solid token(colors.ws.line)', maskImage: 'linear-gradient(#000 20%, transparent 90%)', '& > svg': { display: 'none' } } });
export const pill = css({ display: 'none', lg: { position: 'absolute', right: '14px', bottom: '14px', display: 'inline-flex', alignItems: 'center', gap: '6px', minHeight: '44px', paddingInline: '20px 16px', borderRadius: '99px', bg: 'ws.actionSoft', color: 'ws.onAvatar', fontFamily: 'wsUi', fontSize: '15px', fontWeight: 'black', textDecoration: 'none', _dark: { bg: 'ws.avatar' } } });
export const empty = css({ margin: 0, padding: '14px 3px', fontFamily: 'wsUi', fontSize: '15px', fontWeight: 'bold', lineHeight: '20px', color: 'ws.skyText', lg: { padding: '16px 0', color: 'ws.textMuted' } });
export const bar = css({ display: 'block', marginBottom: '8px' });
