import { useEffect, useRef, type Ref } from 'react';
import { css, cx } from 'styled-system/css';
import { plainCard } from '@/ui/player/SettingsRow';
import { Bird } from './Bird';
import { button, primary, quiet } from './pageStyles';
import { SkyPage } from './SkyPage';

const card = cx(plainCard, css({ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '12px', padding: '28px 20px 22px', textAlign: 'center' }));
// Its feet stand on the edge of the card, 8 of the 48 units of its drawing above the bottom.
const perch = css({ position: 'relative', zIndex: 1, display: 'flex', justifyContent: 'center', height: '87px', overflow: 'visible', pointerEvents: 'none' });
const heading = css({ margin: 0, outline: 'none', fontFamily: 'wsDisplay', fontSize: '25px', fontWeight: 'semibold', lineHeight: '1.15' });
const words = css({ margin: 0, fontSize: '16px', lineHeight: '24px', textWrap: 'balance' });
const act = css({ marginTop: '8px' });
// Without a title in the bar, the card would lie over the bottom of the sun.
const underSky = css({ marginTop: '26px' });

interface Notice {
  readonly title: string;
  readonly text?: string;
  readonly action: { readonly label: string; readonly onClick: () => void };
  readonly other?: Notice['action'];
}

/** The bird on the edge of the card that follows. */
export function PerchedBird() {
  return <div className={perch}><Bird width={130} /></div>;
}

/** One thing to say, and the way on from there. */
export function NoticeCard({ title, text, action, other, level = 1, titleRef }: Notice & {
  /** 2 on a page that already has a title. */
  readonly level?: 1 | 2;
  readonly titleRef?: Ref<HTMLHeadingElement>;
}) {
  const Heading = level === 1 ? 'h1' : 'h2';
  return (
    <div>
      <PerchedBird />
      <div className={card}>
        <Heading ref={titleRef} tabIndex={titleRef ? -1 : undefined} className={heading}>{title}</Heading>
        {text ? <p className={words}>{text}</p> : null}
        <button type="button" className={cx(button, primary, act)} onClick={action.onClick}>{action.label}</button>
        {other ? <button type="button" className={cx(button, quiet)} onClick={other.onClick}>{other.label}</button> : null}
      </div>
    </div>
  );
}

/** A page that holds nothing else. */
export function NoticePage({ interrupts = false, ...notice }: Notice & {
  /** It takes the place of the page the player was on, focus included. */
  readonly interrupts?: boolean;
}) {
  const title = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    if (interrupts) title.current?.focus({ preventScroll: true });
  }, [interrupts]);
  return <SkyPage backTo="/" ends="garden"><div className={underSky}><NoticeCard {...notice} titleRef={interrupts ? title : undefined} /></div></SkyPage>;
}
