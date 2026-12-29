import { css, cx } from 'styled-system/css';
import { Cell, DefCell, Lockup, type AnswerDirection, type CellState } from '@/design-system';
import { HomeSkyArt } from '@/ui/home/HomeSkyArt';
import { SkyBody } from '@/ui/home/SkyBody';
import { OG_IMAGES, type OgImageName } from '@/ui/seo/ogImages';
import { Bird } from '@/ui/page/Bird';

const CELL = 112;

const card = css({ position: 'fixed', top: 0, left: 0, width: '1200px', height: '630px', overflow: 'hidden', color: 'ws.skyText', bgImage: 'linear-gradient(token(colors.ws.skyTop), token(colors.ws.skyMid) 40%, token(colors.ws.pageTop) 82%, token(colors.ws.pageBottom))' });
const words = css({ position: 'absolute', left: '72px', top: '66px' });
const besideBoard = css({ width: '560px', height: '495px', display: 'flex', flexDirection: 'column', justifyContent: 'center', alignItems: 'flex-start' });
const title = css({ margin: '54px 0 0 -4px', fontFamily: 'wsDisplay', fontSize: '92px', fontWeight: 'semibold', lineHeight: '1.04', textWrap: 'balance' });
const line = css({ margin: '26px 0 0', fontFamily: 'wsUi', fontSize: '38px', fontWeight: 'black', lineHeight: '1.25' });
const sun = css({ position: 'absolute', top: '6px', right: '16px', width: '250px', height: '250px' });
const bough = css({ position: 'absolute', insetInline: 0, bottom: '28px', height: '100px', transform: 'scale(1.5)', transformOrigin: '0 100%', width: '800px' });
const board = css({ position: 'absolute', right: '72px', top: '82px', display: 'grid', gap: '5px', '& [data-cell-state], & [data-defcell]': { borderRadius: '16px' } });
const perch = css({ display: 'flex', alignItems: 'flex-end', justifyContent: 'center', transform: 'translateY(9px)' });

interface Word { readonly clue: string; readonly answer: string }
interface Square { readonly across: ReadonlyArray<Word>; readonly down: ReadonlyArray<Word>; readonly states: ReadonlyArray<ReadonlyArray<CellState>>; readonly current?: string }

// Invented for these pictures: a grid of the site would give its answers away.
const SEA = {
  across: [{ clue: 'Années vécues', answer: 'AGE' }, { clue: 'Grande bleue', answer: 'MER' }, { clue: 'Terre dans l’eau', answer: 'ILE' }],
  down: [{ clue: 'Copain', answer: 'AMI' }, { clue: 'Grand froid', answer: 'GEL' }, { clue: 'Longue période', answer: 'ERE' }],
} as const;
const FARM = {
  across: [{ clue: 'Serpent', answer: 'BOA' }, { clue: 'On le respire', answer: 'AIR' }, { clue: 'Sans eau', answer: 'SEC' }],
  down: [{ clue: 'Pas haut', answer: 'BAS' }, { clue: 'Oiseau de ferme', answer: 'OIE' }, { clue: 'Lance des flèches', answer: 'ARC' }],
} as const;
const all = (state: CellState) => [0, 1, 2].map(() => [state, state, state]);

const SQUARES: Partial<Record<OgImageName, Square>> = {
  home: { ...FARM, states: [['solved', 'solved', 'solved'], ['filled', 'filled', 'filled'], ['filled', 'filled', 'filled']] },
  grille: { ...SEA, states: [['solved', 'empty', 'empty'], ['solved', 'active', 'activeWord'], ['solved', 'empty', 'empty']], current: 'Grande bleue' },
  aide: { ...FARM, states: all('empty') },
};

function Board({ across, down, states, current }: Square) {
  const active = (clue: string) => (clue === current ? 0 : undefined);
  return (
    <div className={board} style={{ gridTemplateColumns: `repeat(4, ${CELL}px)`, fontSize: CELL * 0.3 }}>
      <span className={perch}><Bird width={104} /></span>
      {down.map(({ clue }) => <DefCell key={clue} clues={[clue]} activeClue={active(clue)} />)}
      {across.map(({ clue, answer }, row) => [
        <DefCell key={clue} clues={[clue]} activeClue={active(clue)} />,
        ...[...answer].map((letter, col) => {
          const arrows: AnswerDirection[] = [...(col === 0 ? ['right' as const] : []), ...(row === 0 ? ['down' as const] : [])];
          const state = states[row]![col]!;
          return <Cell key={`${clue}${col}`} state={state} letter={state === 'solved' || state === 'filled' ? letter : undefined} selected={clue === current} arrows={arrows} />;
        }),
      ])}
    </div>
  );
}

/** The picture a shared link shows: drawn with the site itself, photographed by `pnpm og:images`. */
export function OgCard({ name }: { readonly name: OgImageName }) {
  const { title: heading, line: detail } = OG_IMAGES[name];
  const square = SQUARES[name];
  return (
    <main className={card} lang="fr" data-og-card="">
      {square ? <Board {...square} /> : (
        <>
          <SkyBody now={new Date()} className={sun} />
          <div className={bough}><HomeSkyArt week={['solved', 'solved', 'solved', 'solved', 'solved', 'solved', 'none']} /></div>
        </>
      )}
      <div className={cx(words, square && besideBoard)}>
        <Lockup tone="sky" iconSize={74} textSize={52} gap={16} />
        <h1 className={title}>{heading}</h1>
        {detail ? <p className={line}>{detail}</p> : null}
      </div>
    </main>
  );
}
