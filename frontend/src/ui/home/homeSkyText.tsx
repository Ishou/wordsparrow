import type { ReactNode } from 'react';
import { Link } from '@tanstack/react-router';
import { Timer } from '@phosphor-icons/react';
import { bucketForHour } from '@/domain/session/dayBucket';
import { t } from '@/ui/i18n';
import { greetingForBucket } from './HomeGreetingArt';
import type { HomeSkyProps, SkyChip } from './HomeSky';
import { skyAction } from './homeStyles';
import { inSentence, playTime, twoLineDate, waitTime } from './homeText';
import type { HomeModel } from './useHomeModel';

type SkyText = Pick<HomeSkyProps, 'hello' | 'title' | 'lead' | 'chips' | 'action'>;

function PlayToday({ label }: { readonly label: string }) {
  return <Link to="/play" preload="intent" className={skyAction}>{label}</Link>;
}

function mainAction({ today, action, catchUp, retryToday }: HomeModel): ReactNode {
  if (today.status === 'error') return <button type="button" className={skyAction} onClick={retryToday}>{t('common.retry')}</button>;
  if (action.kind === 'resume') return <PlayToday label={t('home.play.cta.resume')} />;
  if (action.kind === 'finish-other') {
    const { grid } = action;
    return (
      <Link to="/play" search={grid.kind === 'daily' ? { date: grid.date } : { grille: grid.puzzleId }} preload="intent" className={skyAction}>
        {t('home.play.cta.finish', { title: inSentence(grid.title) })}
      </Link>
    );
  }
  if (today.status === 'unavailable') return <button type="button" className={skyAction} disabled>{t('home.play.cta.unavailable')}</button>;
  if (today.status === 'solved') {
    return catchUp.length > 0 ? (
      <Link to="/play" search={{ date: catchUp[0].date }} preload="intent" className={skyAction}>{t('home.play.cta.catchUp', { title: inSentence(catchUp[0].title) })}</Link>
    ) : (
      <Link to="/grilles" className={skyAction}>{t('home.play.cta.browse')}</Link>
    );
  }
  return <PlayToday label={t('home.play.cta.today')} />;
}

function timeChip(seconds: number | null): SkyChip[] {
  if (seconds === null) return [];
  const time = playTime(seconds);
  return [{ key: 'time', icon: <Timer size={17} weight="bold" aria-hidden="true" />, text: time, label: t('home.chip.time', { time }) }];
}

/** What the sky says, and the one thing its button does. */
export function skyText(model: HomeModel, now: Date): SkyText {
  const { today, action } = model;
  const hello = greetingForBucket(bucketForHour(now.getHours()));
  if (model.isNewPlayer !== false) {
    const playable = today.status === 'loading' || today.status === 'none';
    return { title: t('home.title.first'), lead: t('home.lead.first'), action: playable ? <PlayToday label={t('home.play.cta.first')} /> : mainAction(model) };
  }
  if (today.status === 'solved') {
    const chips = [...timeChip(today.seconds), { key: 'next', text: t('home.chip.next', { wait: waitTime(model.minutesUntilNextGrid) }) }];
    return { hello, title: t('home.title.done'), chips, action: mainAction(model) };
  }
  if (today.status === 'error') return { hello, title: t('home.title.error'), action: mainAction(model) };
  if (today.status === 'started') {
    const pct = `${today.pct} %`;
    const chips = [{ key: 'filled', text: pct, label: t('home.chip.filled', { pct }) }, ...timeChip(today.seconds)];
    return { hello, title: twoLineDate(model.todayIso), chips, action: mainAction(model) };
  }
  const chips = today.status === 'unavailable' && action.kind === 'finish-other' ? [{ key: 'soon', text: t('home.chip.soon') }] : [];
  return { hello, title: twoLineDate(model.todayIso), chips, action: mainAction(model) };
}
