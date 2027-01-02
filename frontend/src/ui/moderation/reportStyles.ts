import { css, cx } from 'styled-system/css';
import { groundWords } from '@/ui/page/Ground';
import { button, rowPastWords } from '@/ui/page/pageStyles';
import { plainCard } from '@/ui/player/SettingsRow';

export const sections = css({ display: 'flex', flexDirection: 'column', gap: '28px' });
// Hidden until the grids above have come, so that nothing is pushed down.
export const afterGrids = css({ '&[hidden], &:empty': { display: 'none' } });
export const list = css({ listStyle: 'none', margin: '0 -3px', padding: 0, display: 'grid', gridTemplateColumns: 'minmax(0, 1fr)', gap: '12px', lg: { gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gap: '16px' } });
export const card = cx(plainCard, css({ display: 'flex', flexDirection: 'column', gap: '2px', height: '100%', padding: '14px 18px', overflowWrap: 'anywhere' }));
export const headLine = css({ display: 'flex', alignItems: 'baseline', justifyContent: 'space-between', gap: '12px' });
export const word = css({ margin: 0, fontFamily: 'wsDisplay', fontSize: '19px', fontWeight: 'semibold', lineHeight: '24px' });
export const clue = css({ margin: 0, fontSize: '17px', fontWeight: 'bold', lineHeight: '23px' });
export const why = css({ margin: '4px 0 0', fontSize: '15px', lineHeight: '20px' });
export const harmful = css({ color: 'ws.danger', fontWeight: 'black' });
export const muted = css({ margin: 0, fontSize: '14px', fontWeight: 'bold', lineHeight: '20px', color: 'ws.textMuted' });
export const foot = css({ marginTop: 'auto', paddingTop: '12px' });
export const footRow = cx(rowPastWords, css({ display: 'flex', flexWrap: 'wrap', gap: '10px', '& > button': { flex: '1 1 7em', width: 'auto' } }));
export const small = cx(button, css({ '&&': { minHeight: '46px', fontSize: '16px' } }));
// As tall as the buttons it takes the place of, so that no card moves.
export const settled = css({ display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: '0 12px', minHeight: '46px', fontSize: '15px', fontWeight: 'black', lineHeight: '20px', outline: 'none' });
export const onGroundLine = cx(groundWords, css({ margin: 0, fontSize: '16px', lineHeight: '24px' }));
export const entries = css({ margin: 0, '& > div': { padding: '8px 0', borderBottom: '1px solid token(colors.ws.line)' }, '& dt': { fontSize: '16px', fontWeight: 'black', lineHeight: '22px' }, '& dd': { margin: 0, fontSize: '16px', lineHeight: '22px' } });
export const apart = css({ display: 'flex', flexWrap: 'wrap', justifyContent: 'center', gap: '0 20px', marginTop: '4px', paddingTop: '8px', borderTop: '1px solid token(colors.ws.line)' });
export const dangerWords = css({ color: 'ws.danger' });
