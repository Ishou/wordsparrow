import { useEffect, useRef, useState, type ReactNode } from 'react';
import { css, cx } from 'styled-system/css';
import { Skeleton } from '@/design-system';
import { sectionTitle } from '@/ui/grids/gridsStyles';
import { t } from '@/ui/i18n';
import { PerchedBird } from '@/ui/page/NoticePage';
import { button, onSky } from '@/ui/page/pageStyles';
import { card, list, onGroundLine, sections, word } from './reportStyles';

const nothing = css({ alignItems: 'center', padding: '28px 20px', textAlign: 'center' });
const title = cx(sectionTitle, css({ marginBottom: '10px' }));

type Items<T> = readonly T[] | 'loading' | 'failed';
interface Loaded<T> { readonly items: Items<T>; readonly retry: () => void }

/** Read once, so that what is decided keeps its place until the page is opened again. */
export function useLoaded<T>(load: () => Promise<readonly T[]>): Loaded<T> {
  const [items, setItems] = useState<Items<T>>('loading');
  const [turn, setTurn] = useState(0);
  const latest = useRef(load);
  useEffect(() => { latest.current = load; });
  useEffect(() => {
    let alive = true;
    latest.current().then((found) => { if (alive) setItems(found); }, () => { if (alive) setItems('failed'); });
    return () => { alive = false; };
  }, [turn]);
  return { items, retry: () => { setItems('loading'); setTurn((n) => n + 1); } };
}

/** One kind of report. */
export function ReportList<T>({ name, loaded: { items, retry }, keyOf, children }: { readonly name: string; readonly loaded: Loaded<T>; readonly keyOf: (item: T) => string; readonly children: (item: T) => ReactNode }) {
  if (items === 'loading') return <div role="status" aria-label={t('reports.loading')} className={list}>{[0, 1, 2, 3].map((i) => <Skeleton key={i} tone="onCard" height={190} radius="var(--radii-ws-card)" />)}</div>;
  if (items !== 'failed' && items.length === 0) return null;
  return (
    <section>
      <h2 className={title}>{items === 'failed' || items.length < 2 ? name : `${name} (${items.length})`}</h2>
      {items === 'failed' ? <div role="alert" className={sections}><p className={onGroundLine}>{t('reports.loadFailed')}</p><button type="button" className={cx(button, onSky)} onClick={retry}>{t('reports.retry')}</button></div>
        : <ul className={list}>{items.map((item) => <li key={keyOf(item)}>{children(item)}</li>)}</ul>}
    </section>
  );
}

export const Nothing = ({ children }: { readonly children: string }) => <div><PerchedBird /><div className={cx(card, nothing)}><h2 className={word}>{children}</h2></div></div>;
