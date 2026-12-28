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
// Without a title in the bar, the card would lie over the bottom of the sun.
const underSky = css({ marginTop: '26px' });

interface Action {
  readonly label: string;
  readonly onClick: () => void;
}

interface Notice {
  readonly title: string;
  readonly text: string;
  readonly action: Action;
}

/** One thing to say, and the way on from there. */
export function NoticeCard({ title, text, action, level = 1 }: Notice & {
  /** 2 on a page that already has a title. */
  readonly level?: 1 | 2;
}) {
  const Heading = level === 1 ? 'h1' : 'h2';
  return (
    <div className={card}>
      <Bird width={96} />
      <Heading className={heading}>{title}</Heading>
      <p className={words}>{text}</p>
      <button type="button" className={cx(button, primary, act)} onClick={action.onClick}>{action.label}</button>
    </div>
  );
}

/** A page that holds nothing else. */
export function NoticePage(notice: Notice) {
  return <SkyPage backTo="/"><div className={underSky}><NoticeCard {...notice} /></div></SkyPage>;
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
      <div className={cx(card, underSky)}>
        <Bird width={96} />
        <p className={wait} role={announced ? 'status' : undefined}>{text}</p>
        {action ? <button type="button" className={cx(button, primary, act)} onClick={action.onClick}>{action.label}</button> : null}
      </div>
    </SkyPage>
  );
}
