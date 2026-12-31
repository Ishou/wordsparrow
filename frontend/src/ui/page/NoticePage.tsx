import { useEffect, useRef, type Ref } from 'react';
import { css, cx } from 'styled-system/css';
import { plainCard } from '@/ui/player/SettingsRow';
import { Bird } from './Bird';
import { button, primary, quiet } from './pageStyles';
import { SkyPage } from './SkyPage';

const card = cx(plainCard, css({ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '12px', padding: '26px 20px 20px', textAlign: 'center' }));
const heading = css({ margin: '6px 0 0', outline: 'none', fontFamily: 'wsDisplay', fontSize: '25px', fontWeight: 'semibold', lineHeight: '1.15' });
const words = css({ margin: 0, fontSize: '16px', lineHeight: '24px', textWrap: 'balance' });
const stacked = css({ display: 'grid', alignItems: 'center', '& > *': { gridArea: '1 / 1' } });
const unsaid = css({ visibility: 'hidden' });
const act = css({ marginTop: '8px' });
// Without a title in the bar, the card would lie over the bottom of the sun.
const underSky = css({ marginTop: '26px' });

interface Notice {
  readonly title: string;
  readonly text?: string;
  /** For a text that may come later, empty until then: the longest it can be, whose place is kept. It is announced once given. */
  readonly longest?: string;
  readonly action: { readonly label: string; readonly onClick: () => void };
  readonly other?: Notice['action'];
}

/** One thing to say, and the way on from there. */
export function NoticeCard({ title, text, longest, action, other, level = 1, titleRef }: Notice & {
  /** 2 on a page that already has a title. */
  readonly level?: 1 | 2;
  readonly titleRef?: Ref<HTMLHeadingElement>;
}) {
  const Heading = level === 1 ? 'h1' : 'h2';
  return (
    <div className={card}>
      <Bird width={96} />
      <Heading ref={titleRef} tabIndex={titleRef ? -1 : undefined} className={heading}>{title}</Heading>
      {longest === undefined ? (text ? <p className={words}>{text}</p> : null) : (
        <p className={cx(words, stacked)} role="status">
          <span className={unsaid} aria-hidden="true">{longest}</span>
          {text ? <span>{text}</span> : null}
        </p>
      )}
      <button type="button" className={cx(button, primary, act)} onClick={action.onClick}>{action.label}</button>
      {other ? <button type="button" className={cx(button, quiet)} onClick={other.onClick}>{other.label}</button> : null}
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
  return <SkyPage backTo="/"><div className={underSky}><NoticeCard {...notice} titleRef={interrupts ? title : undefined} /></div></SkyPage>;
}
