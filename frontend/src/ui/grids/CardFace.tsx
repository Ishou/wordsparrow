import type { ReactNode } from 'react';
import { css } from 'styled-system/css';

const words = css({ flex: 1, minWidth: 0 });
const name = css({ display: 'block', fontSize: '15px', fontWeight: 'black', lineHeight: '20px', overflowWrap: 'anywhere' });
const detail = css({ display: 'block', fontSize: '13px', fontWeight: 'bold', lineHeight: '18px', color: 'ws.textMuted' });

/** What a grid and a game look like on their card: a picture, a name, one line. */
export function CardFace({ picture, name: called, detail: said }: { readonly picture: ReactNode; readonly name: string; readonly detail: string }) {
  return (
    <>
      {picture}
      <span className={words}><span className={name}>{called}</span>{' '}<span className={detail}>{said}</span></span>
    </>
  );
}
