import { css } from 'styled-system/css';

/** What opens from a button over the grid. */
export const menuPanel = css({ borderRadius: '22px', bg: 'ws.surface', color: 'ws.text', fontFamily: 'wsUi', boxShadow: '0 20px 44px -14px rgba(20,40,50,0.5)', outline: 'none', zIndex: 20, animation: 'wsFade 150ms ease-out', _motionReduce: { animation: 'none' }, '&[hidden]': { display: 'none' } });
