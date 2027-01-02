import { css, cx } from 'styled-system/css';
import { rowPastWords } from '@/ui/page/pageStyles';

export const muted = css({ margin: 0, fontSize: '14px', fontWeight: 'bold', lineHeight: '20px', color: 'ws.textMuted' });
export const footRow = cx(rowPastWords, css({ display: 'flex', flexWrap: 'wrap', gap: '10px', '& > button': { flex: '1 1 7em', width: 'auto' } }));
export const apart = css({ display: 'flex', flexWrap: 'wrap', justifyContent: 'center', gap: '0 20px', marginTop: '4px', paddingTop: '8px', borderTop: '1px solid token(colors.ws.line)' });
export const dangerWords = css({ color: 'ws.danger' });
