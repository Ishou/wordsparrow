import { css, cx } from 'styled-system/css';
import { roundButton } from '@/ui/page/pageStyles';

/** What lies on the sky above a grid: a small sheet of paper. */
export const onSky = css({ '&&': { bg: { base: 'ws.surface', _dark: 'ws.surface' }, color: 'ws.text', borderRadius: 'wsPlayButton', boxShadow: 'wsCard' } });
export const headerButton = cx(roundButton, onSky);
