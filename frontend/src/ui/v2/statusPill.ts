import { css } from 'styled-system/css';

// State of a subscription or of a receipt; the pastels are the same day and night.
export const pill = css({ flex: 'none', padding: '4px 9px', borderRadius: '9px', fontFamily: 'wsUi', fontSize: '13px', fontWeight: 'black', lineHeight: '18px' });
export const pillGood = css({ bg: '#DDF0E5', color: '#214B40' });
export const pillWait = css({ bg: 'ws.markerSoft', color: 'ws.onMarkerSoft' });
export const pillMuted = css({ bg: '#F8F3E6', color: '#4C4824' });
export const pillBad = css({ bg: 'ws.dangerSoft', color: 'ws.danger' });
