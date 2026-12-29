import { Link } from '@tanstack/react-router';
import { CaretRight, Hash, Plus } from '@phosphor-icons/react';
import { css, cx } from 'styled-system/css';
import { t } from '@/ui/i18n';
import { useBackDismiss } from '@/ui/lib/useBackDismiss';
import { errorText } from '@/ui/page/pageStyles';
import { Sheet } from '@/ui/page/Sheet';
import { RowFace } from '@/ui/player/SettingsRow';
import { cardPastWords, focusable, sinks } from './homeStyles';

const choice = cx(cardPastWords, focusable, sinks, css({
  '--veil': 'token(colors.ws.action)', display: 'flex', alignItems: 'center', gap: '14px', minHeight: '68px', padding: '10px 16px', border: 0, borderRadius: '18px', bg: 'ws.surfaceSoft', color: 'ws.text',
  fontFamily: 'wsUi', textAlign: 'left', textDecoration: 'none', cursor: 'pointer', '&[aria-busy=true]': { cursor: 'progress' }, '&:is(a)[aria-disabled=true]': { opacity: 0.55, cursor: 'not-allowed' },
}));
const caret = css({ flex: 'none' });
const failure = css({ margin: 0 });

export interface TogetherSheetProps {
  readonly open: boolean;
  readonly onClose: () => void;
  readonly onCreate: () => void;
  readonly pending: boolean;
  readonly failed: boolean;
}

/** To play together, start a game or join one: a guest who holds a code must not create a game by mistake. */
export function TogetherSheet({ open, onClose, onCreate, pending, failed }: TogetherSheetProps) {
  useBackDismiss(open, onClose);
  const arrow = <CaretRight className={caret} size={17} weight="bold" aria-hidden="true" />;
  return (
    <Sheet open={open} onClose={onClose} underFinger title={t('home.modes.multi')} description={t('home.together.text')} testId="together-sheet">
      <button type="button" className={choice} onClick={() => { if (!pending) onCreate(); }} aria-busy={pending || undefined} aria-disabled={pending || undefined}>
        <RowFace icon={Plus} tone="rose" label={t(pending ? 'home.coop.cta.creating' : 'home.together.create')} sub={t('home.together.create.detail')} />{arrow}
      </button>
      {/* Takes the place of the entry that Back closes the sheet with, so that Back from the page finds the home at once. */}
      <Link to="/join" replace disabled={pending} className={choice}>
        <RowFace icon={Hash} tone="ciel" label={t('home.together.join')} sub={t('home.together.join.detail')} />{arrow}
      </Link>
      {failed ? <p className={cx(errorText, failure)} role="alert">{t('grids.games.createFailed')}</p> : null}
    </Sheet>
  );
}
