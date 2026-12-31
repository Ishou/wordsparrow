import type { ReactNode } from 'react';
import { ArrowUUpLeft } from '@phosphor-icons/react';
import { css, cx } from 'styled-system/css';
import { Cell } from '@/design-system';
import { t } from '@/ui/i18n';
import { button, deep } from '@/ui/page/pageStyles';

const box = css({ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', gap: '10px', color: 'ws.text', fontFamily: 'wsUi', '@media (max-height: 640px)': { gap: '6px', '& > ul': { paddingBlock: '4px' }, '& a, & button': { minHeight: '46px' } } });
const samples = css({ display: 'flex', flexWrap: 'wrap', justifyContent: 'center', columnGap: '18px', rowGap: '6px', margin: 0, padding: '10px 14px', listStyle: 'none', borderRadius: 'wsCardSmall', bg: 'ws.surface', fontSize: '15px', fontWeight: 'bold', lineHeight: '20px', '& > li': { display: 'flex', alignItems: 'center', gap: '8px' } });
const sample = css({ width: '26px', flex: 'none', fontSize: '11px' });

/** In place of the keys while the solution shows: whose letter is whose, the way back, and the way on. */
export function SolutionKey({ onBack, next }: { readonly onBack: () => void; readonly next?: ReactNode }) {
  return (
    <div className={box}>
      <ul className={samples}>
        <li><span className={sample} aria-hidden="true"><Cell state="filled" letter="A" /></span>{t('play.solution.key.own')}</li>
        <li><span className={sample} aria-hidden="true"><Cell state="given" letter="A" /></span>{t('play.solution.key.given')}</li>
      </ul>
      {/* The second tap of a double tap on « Voir la solution » must not leave the grid. */}
      {next ? <div onClickCapture={(event) => { if (event.detail > 1) { event.preventDefault(); event.stopPropagation(); } }}>{next}</div> : null}
      <button type="button" className={cx(button, deep)} onClick={onBack}><ArrowUUpLeft size={20} weight="bold" aria-hidden="true" />{t('play.solution.back')}</button>
    </div>
  );
}
