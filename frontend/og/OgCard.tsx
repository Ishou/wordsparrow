import { css } from 'styled-system/css';
import { Cell, DefCell, NAME_LARGE, Wordmark, type AnswerDirection, type CellState } from '@/design-system';
import { OG_IMAGES, type OgImageName } from '@/ui/seo/ogImages';
import { Bird } from '@/ui/page/Bird';
import garden from './garden.svg';

const CELL = 100;
const BIRD = 118;

const card = css({ position: 'fixed', top: 0, left: 0, width: '1200px', height: '630px', overflow: 'hidden', color: 'ws.skyText' });
const scene = css({ position: 'absolute', inset: 0 });
const words = css({ position: 'absolute', left: '72px', top: '63px', width: '540px' });
const title = css({ margin: '23px 0 0 -2px', fontFamily: 'wsDisplay', fontSize: '66px', fontWeight: 'bold', lineHeight: '1.06', textWrap: 'balance' });
const line = css({ margin: '14px 0 0', fontFamily: 'wsUi', fontSize: '32px', fontWeight: 'black', lineHeight: '1.25' });
const board = css({ position: 'absolute', right: '48px', top: '162px', display: 'grid', gap: '4px', padding: '8px', borderRadius: '14px', bg: 'ws.popBoard', boxShadow: 'wsCard' });
// In the bird's drawing the feet end at 40 of 48: they stand on the edge of the board.
const perch = css({ position: 'absolute', right: '4px', bottom: '100%', transform: 'translateY(16.67%)' });
const bank = css({ position: 'absolute', right: '110px', bottom: '58px' });

// Invented for these pictures: a grid of the site would give its answers away. '#' a clue cell.
const ROWS = ['#C#C#', 'MATIN', '#LIEU', 'MERLE'];
const CLUES: Readonly<Record<string, readonly string[]>> = {
  '0,0': ['Fond du navire', 'Début du jour'], '0,2': ['Bleu ou gris', 'Vise le but'], '0,4': ['Sans habits'], '2,0': ['Endroit', 'Siffle en noir'],
};
const ARROWS: Readonly<Record<string, readonly AnswerDirection[]>> = {
  '0,1': ['right-down'], '1,0': ['down-right'], '0,3': ['right-down'], '1,2': ['down'], '1,4': ['down'], '2,1': ['right'], '3,0': ['down-right'],
};

type Look = (row: number, column: number) => CellState;
const isRose = (row: number, column: number) => row === 1 || column === 3;
const BOARDS: Partial<Record<OgImageName, { readonly look: Look; readonly inHand?: boolean }>> = {
  home: { look: (row, column) => (isRose(row, column) ? 'activeWord' : 'filled') },
  grille: { look: (row, column) => (isRose(row, column) ? 'solved' : row === 2 ? (column === 1 ? 'active' : 'activeWord') : 'empty'), inHand: true },
  aide: { look: () => 'empty' },
};

function Board({ name }: { readonly name: OgImageName }) {
  const { look, inHand = false } = BOARDS[name]!;
  const written = (row: number, column: number) => name === 'home' || (inHand && isRose(row, column));
  return (
    <div className={board} style={{ gridTemplateColumns: `repeat(${ROWS[0]!.length}, ${CELL}px)`, fontSize: CELL * 0.3 }}>
      <span className={perch}><Bird width={BIRD} mirrored /></span>
      {ROWS.flatMap((line, row) => [...line].map((letter, column) => {
        const key = `${row},${column}`;
        const clues = CLUES[key];
        if (clues) return <DefCell key={key} clues={clues} activeClue={inHand && row === 2 ? 0 : undefined} />;
        return <Cell key={key} state={look(row, column)} letter={written(row, column) ? letter : undefined} selected={inHand && row === 2} arrows={ARROWS[key]} />;
      }))}
    </div>
  );
}

/** The picture a shared link shows: drawn with the site itself, photographed by `pnpm og:images`. */
export function OgCard({ name }: { readonly name: OgImageName }) {
  const { title: heading, line: detail } = OG_IMAGES[name];
  return (
    <main className={card} lang="fr" data-og-card="">
      <img src={garden} alt="" className={scene} />
      {BOARDS[name] ? <Board name={name} /> : <span className={bank}><Bird width={250} /></span>}
      <div className={words}>
        <Wordmark size={30} drawing={NAME_LARGE} />
        <h1 className={title}>{heading}</h1>
        {detail ? <p className={line}>{detail}</p> : null}
      </div>
    </main>
  );
}
