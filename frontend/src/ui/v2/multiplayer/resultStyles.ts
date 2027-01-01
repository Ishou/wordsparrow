import { css, cx } from 'styled-system/css';
import { plainCard } from '@/ui/player/SettingsRow';

export const list = cx(plainCard, css({ listStyle: 'none', margin: 0, padding: '6px 18px', '& > :not(:last-child)': { borderBottom: '1px solid token(colors.ws.line)' } }));
export const row = css({ display: 'flex', alignItems: 'center', gap: '12px', minHeight: '58px', padding: '6px 0' });
export const crowded = css({ '& > li': { minHeight: '48px', padding: '4px 0' } });
export const name = css({ flex: 1, minWidth: 0, fontSize: '16px', fontWeight: 'black', lineHeight: '20px', overflowWrap: 'anywhere' });
export const count = css({ flex: 'none', fontSize: '15px', fontWeight: 'black', fontVariantNumeric: 'tabular-nums' });
// Stays in view under a long list: the next game starts by itself within seconds.
const inView = css({ position: 'sticky', bottom: '14px', zIndex: 1 });
export const mainAction = cx(inView, css({ borderRadius: 'wsControl', boxShadow: 'wsResultAction' }));
// White over the white list: its edge has to show.
export const claimInView = cx(inView, css({ filter: 'drop-shadow(0 -3px 7px rgba(20,64,47,0.28))' }));
export const others = css({ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: '12px', _empty: { display: 'none' } });
export const wayHome = css({ display: 'flex', justifyContent: 'center' });
