import { Fragment, useRef, type CSSProperties, type FocusEvent, type RefObject } from 'react';
import { Link } from '@tanstack/react-router';
import { CaretRight } from '@phosphor-icons/react';
import { cx } from 'styled-system/css';
import { breathes, Skeleton } from '@/design-system';
import type { LobbyId } from '@/domain/game';
import { gameDetail, gameName } from '@/ui/grids/gamesModel';
import { RetryButton } from '@/ui/grids/RetryButton';
import type { Games } from '@/ui/grids/useGames';
import { cardOnComputer, sectionHead, sectionTitle, sinks, veil } from '@/ui/home/homeStyles';
import { SeeAllLink, type SeeAllLinkProps } from '@/ui/home/SeeAllLink';
import { t } from '@/ui/i18n';
import { useWaited } from '@/ui/lib/useWaited';
import { appears } from '@/ui/page/pageStyles';
import { Crowd } from './Crowd';
import { GameLink } from './GameLink';
import { GridLink } from './GridLink';
import { gridDetail, gridName } from './gridWords';
import { isMissed, type ResumeEntry } from './resumeModel';
import * as s from './resumeStyles';
import { Thumb } from './Thumb';
import { useKeptRail } from './useKeptRail';
import type { Resume } from './useResume';

/** Lines of the notebook that show without being cut. */
export const LINES = 5;
const IN_ROW = 12;
const TO = '/grilles/en-cours';

export interface ResumeSectionProps {
  readonly resume: Resume;
  /** Everything unfinished on the page « Voir les N » leads to. */
  readonly count: number;
  readonly countState: SeeAllLinkProps['state'];
  /** How many places to keep while waiting. */
  readonly expected: number;
  /** Set while `expected` is a guess: a computer then shows no link that could end elsewhere. */
  readonly guessed?: boolean;
  /** Lines the notebook has room for. */
  readonly lines?: number;
  readonly games?: Pick<Games, 'failed' | 'retry' | 'claim'>;
}

/** What the player began: a row to push along on a phone, a notebook on a computer (ADR-0129 §18). */
export function ResumeSection({ resume: { entries, waiting, place, steady }, count, countState, expected, guessed = false, lines = LINES, games }: ResumeSectionProps) {
  const title = useRef<HTMLHeadingElement>(null);
  const { rail, keep } = useKeptRail<HTMLUListElement>(entries.map(({ key }) => key).join());
  const waited = useWaited(waiting);
  const now = new Date();
  const shown = entries.slice(0, IN_ROW);
  const total = waiting ? expected : entries.length + (place === null ? 0 : 1);
  // What comes once the list of the last visit is drawn stands after it, in no line of the notebook: the others would shrink.
  const drawn = steady ?? total;
  const cut = drawn > lines && lines === LINES;
  const inBook = cut ? lines - 1 : Math.min(lines, drawn);
  const onlyMissed = !waiting && place === null && entries.length > 0 && entries.every(isMissed);
  const seeAll = !onlyMissed && (count > 1 || total > drawn) ? { to: TO, count, state: count > 1 ? countState : 'late' } as const : null;
  const heldPlace = <li key="place" className={s.item}><GamesPlace failed={games?.failed === true} onRetry={games?.retry} title={title} /></li>;
  const placeAt = place === null ? -1 : place;
  const under = cut && !waiting ? entries[inBook - (placeAt >= 0 ? 1 : 0)] : undefined;
  return (
    <section className={s.section} aria-busy={waiting || undefined}>
      <div className={sectionHead}>
        <h2 ref={title} tabIndex={-1} className={sectionTitle} style={{ outline: 'none' }}>{t(onlyMissed ? 'home.list.catchUp' : 'home.resume.title')}</h2>
        {seeAll ? <SeeAllLink {...seeAll} className={cut || guessed ? s.phoneOnly : undefined} /> : null}
      </div>
      <div className={cx(s.book, cardOnComputer)}>
        {total === 0 ? <p className={s.empty}>{t('v2.grilles.empty.progress.title')}</p> : (
          <ul ref={rail} onScroll={keep} onFocus={bringWhole} className={cx(s.list, waited && appears)} data-steady={steady === undefined ? undefined : ''} style={{ '--drawn': steady } as CSSProperties}>
            {waiting ? Array.from({ length: expected }, (_, i) => <li key={i} className={s.item} data-beyond={i >= inBook ? '' : undefined}><Waiting lone={total === 1} /></li>) : (
              <>
                {shown.map((entry, i) => (
                  <Fragment key={entry.key}>
                    {i === placeAt ? heldPlace : null}
                    <li className={s.item} data-beyond={i + (placeAt >= 0 && placeAt <= i ? 1 : 0) >= inBook ? '' : undefined}><Entry entry={entry} now={now} lone={drawn === 1} onClaim={games?.claim} /></li>
                  </Fragment>
                ))}
                {placeAt >= shown.length ? heldPlace : null}
                {/* For the finger that came to the end of the row; the link beside the title is there for everybody else. */}
                {seeAll && total > 2 ? <li aria-hidden="true" className={cx(s.item, s.phoneOnly)}><Link to={TO} tabIndex={-1} className={cx(veil, sinks, s.endTile)}>{t('home.list.seeEverything')}<CaretRight size={18} weight="bold" /></Link></li> : null}
              </>
            )}
          </ul>
        )}
        {under ? <div className={s.cut} aria-hidden="true"><Face entry={under} now={now} /></div> : null}
        {cut && waiting ? <div className={cx(s.cut, breathes)} aria-hidden="true"><Blank /></div> : null}
        {cut && seeAll ? <SeeAllLink {...seeAll} pill={cx(veil, sinks, s.pill)} /> : null}
      </div>
    </section>
  );
}

/** The browser stops between two cards, and the row would then settle on the next one and cut the one in focus: it stops on this one instead. */
function bringWhole({ target, currentTarget: row }: FocusEvent<HTMLElement>): void {
  const item = target.closest('li');
  if (!item || !target.matches(':focus-visible')) return;
  const { left, right, width } = item.getBoundingClientRect();
  const settled = row.scrollLeft % (width + s.GAP) < 1;
  if (!settled || left < 0 || right > row.getBoundingClientRect().right) item.scrollIntoView?.({ inline: 'start', block: 'nearest' });
}

function wordsOf(entry: ResumeEntry, now: Date): { readonly name: string; readonly detail: string } {
  if (entry.kind === 'grid') return { name: gridName(entry.grid), detail: entry.gone ? t(entry.grid.kind === 'daily' ? 'home.resume.gone.day' : 'home.resume.gone.grid') : gridDetail(entry.grid, now, true) };
  return { name: gameName(entry.game), detail: entry.gone ? t('home.resume.gone.game') : gameDetail(entry.game, now, true) };
}

function Face({ entry, now, lone = false }: { readonly entry: ResumeEntry; readonly now: Date; readonly lone?: boolean }) {
  const game = entry.kind === 'game';
  const { name, detail } = wordsOf(entry, now);
  return (
    <>
      <span className={cx(lone ? s.artAlone : s.art, game ? s.violet : s.rose, entry.gone && s.gone)}><span className={s.picture}>{game ? <Crowd game={entry.game} size={84} /> : <Thumb pct={entry.grid.pct} />}</span></span>
      <span className={lone ? s.wordsAlone : s.words}><span className={s.name}>{name}</span>{' '}<span className={s.detail}>{detail}</span></span>
      <CaretRight className={s.caret} size={16} weight="bold" aria-hidden="true" />
    </>
  );
}

const NOTHING = () => {};

function Entry({ entry, now, lone, onClaim = NOTHING }: { readonly entry: ResumeEntry; readonly now: Date; readonly lone: boolean; readonly onClaim?: (id: LobbyId) => void }) {
  const className = cx(veil, sinks, lone ? s.alone : s.card);
  const face = <Face entry={entry} now={now} lone={lone} />;
  if (entry.kind === 'game') return <GameLink game={entry.gone ? { ...entry.game, ownerless: false } : entry.game} onClaim={onClaim} className={className}>{face}</GameLink>;
  return <GridLink grid={entry.grid} className={className}>{face}</GridLink>;
}

function Blank({ lone = false }: { readonly lone?: boolean }) {
  return (
    <>
      <span className={cx(lone ? s.artAlone : s.art, s.rose)} />
      <span className={lone ? s.wordsAlone : s.words}><span className={s.bar}><Skeleton width="80%" height={13} tone="onCard" /></span><Skeleton width="50%" height={11} tone="onCard" /></span>
    </>
  );
}

const Waiting = ({ lone }: { readonly lone: boolean }) => <div className={cx(lone ? s.alone : s.card, breathes)}><Blank lone={lone} /></div>;

/** Where the games will stand; says when they cannot be loaded. */
function GamesPlace({ failed, onRetry, title }: { readonly failed: boolean; readonly onRetry?: () => void; readonly title: RefObject<HTMLHeadingElement | null> }) {
  if (!failed || !onRetry) return <><p role="status" className={s.srOnly}>{t('v2.grilles.plusieurs.loading')}</p><Waiting lone={false} /></>;
  return <div className={s.place}><p role="status">{t('home.games.unreachable')}</p><RetryButton onRetry={onRetry} heading={title} /></div>;
}
