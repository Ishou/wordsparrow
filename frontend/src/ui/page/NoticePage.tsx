import { css, cx } from 'styled-system/css';
import { plainCard } from '@/ui/player/SettingsRow';
import { Bird } from './Bird';
import { button, primary } from './pageStyles';
import { SkyPage } from './SkyPage';

const card = cx(plainCard, css({ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '12px', padding: '26px 20px 20px', textAlign: 'center' }));
const heading = css({ margin: '6px 0 0', fontFamily: 'wsDisplay', fontSize: '25px', fontWeight: 'semibold', lineHeight: '1.15' });
const words = css({ margin: 0, fontSize: '16px', lineHeight: '24px', textWrap: 'balance' });
const wait = css({ margin: 0, fontSize: '17px', fontWeight: 'black', lineHeight: '24px' });
const act = css({ marginTop: '8px' });

interface Action {
  readonly label: string;
  readonly onClick: () => void;
}

/** A page with one thing to say, and the way on from there. */
export function NoticePage({ title, text, action }: { readonly title: string; readonly text: string; readonly action: Action }) {
  return (
    <SkyPage backTo="/">
      <div className={card}>
        <Bird width={96} />
        <h1 className={heading}>{title}</h1>
        <p className={words}>{text}</p>
        <button type="button" className={cx(button, primary, act)} onClick={action.onClick}>{action.label}</button>
      </div>
    </SkyPage>
  );
}

/** While something is on its way. */
export function WaitingPage({ text, announced = true, action }: {
  readonly text: string;
  /** False where the page is drawn again at each attempt, which would repeat it to a screen reader. */
  readonly announced?: boolean;
  readonly action?: Action;
}) {
  return (
    <SkyPage backTo="/">
      <div className={card}>
        <Bird width={96} />
        <p className={wait} role={announced ? 'status' : undefined}>{text}</p>
        {action ? <button type="button" className={cx(button, primary, act)} onClick={action.onClick}>{action.label}</button> : null}
      </div>
    </SkyPage>
  );
}
