import { css } from 'styled-system/css';

// State of a subscription or of a receipt; the pastels are the same day and night.
export const pill = css({ flex: 'none', padding: '4px 9px', borderRadius: 'wsTag', fontFamily: 'wsUi', fontSize: '13px', fontWeight: 'black', lineHeight: '18px' });
export const pillGood = css({ bg: 'ws.pillGood', color: 'ws.onPillGood' });
export const pillWait = css({ bg: 'ws.markerSoft', color: 'ws.onMarkerSoft' });
export const pillMuted = css({ bg: 'ws.pillMuted', color: 'ws.onPillMuted' });
export const pillBad = css({ bg: 'ws.dangerSoft', color: 'ws.danger' });
