import { css } from 'styled-system/css';

export const lede = css({
  fontFamily: 'wsUi',
  fontSize: '14px',
  fontWeight: 'semibold',
  lineHeight: '1.6',
  color: 'ws.khaki',
  margin: 0,
});

export const contentCard = css({
  bg: 'ws.card',
  borderRadius: 'wsCardSmall',
  padding: '16px 18px',
  boxShadow: 'wsReading',
});

export const sectionHeading = css({
  display: 'flex',
  alignItems: 'center',
  gap: '8px',
  fontFamily: 'wsDisplay',
  fontWeight: 'semibold',
  fontSize: '16px',
  color: 'ws.jadeInk',
  margin: '0 0 7px',
  _before: {
    content: '""',
    flex: 'none',
    width: '7px',
    height: '7px',
    borderRadius: '50%',
    bg: 'ws.sakura',
  },
});

export const sectionBody = css({
  fontFamily: 'wsUi',
  fontSize: '14px',
  lineHeight: '1.6',
  color: 'ws.contentInk',
  margin: 0,
  '& strong, & b': { fontWeight: 'bold', color: 'ws.jadeInk' },
});
