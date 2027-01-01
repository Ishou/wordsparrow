import { useRef, useState, type FormEvent } from 'react';
import { useNavigate, useRouterState } from '@tanstack/react-router';
import { ClipboardText, X } from '@phosphor-icons/react';
import { css, cx } from 'styled-system/css';
import { LOBBY_CODE_PATTERN, readPastedLobbyCode } from '@/domain/game/lobbyCode';
import { t, type MessageKey } from '@/ui/i18n';
import { button, errorText, primary, quiet } from '@/ui/page/pageStyles';
import { SkyPage } from '@/ui/page/SkyPage';
import { plainCard } from '@/ui/player/SettingsRow';
import { JoinCodeField } from './JoinCodeField';

declare module '@tanstack/react-router' {
  interface HistoryState {
    /** Set when a game was opened without its code. */
    needsCode?: boolean;
    /** Set when the player has just typed the code: they have already asked to come in. */
    codeTyped?: boolean;
  }
}

const card = cx(plainCard, css({ padding: '20px 18px 18px' }));
const hint = css({ margin: 0, fontSize: '16px', lineHeight: '24px' });
const alert = css({ display: 'flex', gap: '9px', margin: '0 0 14px', '& > svg': { flex: 'none', marginTop: '2px' } });
const paste = css({ marginTop: '12px' });
// On paper of its own: on a short screen it lies over the drawings of the page.
const footnote = css({ width: 'fit-content', margin: '16px 0 0', padding: '8px', borderRadius: 'wsControlSmall', bg: 'ws.surface', color: 'ws.text', boxShadow: 'wsOnCard', fontSize: '15px', fontWeight: 'bold', lineHeight: '21px' });
const srOnly = css({ srOnly: true });

const HINT_ID = 'join-hint';
const ERROR_ID = 'join-error';

/** Where a player types or pastes a game code; `/join/$code` then finds the game. */
export function JoinScreen() {
  const navigate = useNavigate();
  const needsCode = useRouterState({ select: ({ location }) => location.state.needsCode === true });
  const inputRef = useRef<HTMLInputElement>(null);
  const [code, setCode] = useState('');
  const [error, setError] = useState<MessageKey | null>(null);
  const [pasted, setPasted] = useState(false);
  const ready = LOBBY_CODE_PATTERN.test(code);
  const canPaste = typeof navigator.clipboard?.readText === 'function';

  const changeCode = (next: string) => {
    setCode(next);
    setError(null);
    setPasted(false);
  };

  const fail = (key: MessageKey) => {
    setError(key);
    setPasted(false);
    inputRef.current?.focus();
  };

  const onPasteClick = async () => {
    // Cleared first so the same message is announced again on a second failure.
    setError(null);
    let text: string;
    try {
      text = await navigator.clipboard.readText();
    } catch {
      fail('join.error.clipboard');
      return;
    }
    const found = readPastedLobbyCode(text);
    if (found == null) {
      fail('join.error.pasted');
      return;
    }
    changeCode(found);
    setPasted(true);
  };

  const onSubmit = (e: FormEvent) => {
    e.preventDefault();
    if (ready) void navigate({ to: '/join/$code', params: { code }, state: { codeTyped: true } });
  };

  return (
    <SkyPage title={t('join.title')} backTo="/" ends="garden">
      <form className={card} onSubmit={onSubmit} autoComplete="off">
        <p id={HINT_ID} className={hint} role={needsCode ? 'alert' : undefined}>{t(needsCode ? 'join.needed' : 'join.hint')}</p>
        <JoinCodeField
          value={code}
          onChange={changeCode}
          onProblem={(problem) => fail(`join.error.${problem}`)}
          errorId={error != null ? ERROR_ID : undefined}
          hintId={HINT_ID}
          inputRef={inputRef}
        />
        {error != null ? <p id={ERROR_ID} className={cx(errorText, alert)} role="alert"><X size={17} weight="bold" aria-hidden="true" />{t(error)}</p> : null}
        <button type="submit" className={cx(button, primary)} disabled={!ready}>
          {t('join.submit')}
        </button>
        {canPaste ? (
          <button type="button" className={cx(button, quiet, paste)} onClick={() => void onPasteClick()}>
            <ClipboardText size={20} weight="bold" aria-hidden="true" />
            {t('join.paste')}
          </button>
        ) : null}
        <p role="status" className={srOnly}>{pasted ? t('join.pasted') : ''}</p>
      </form>
      <p className={footnote}>{t('join.noAccount')}</p>
    </SkyPage>
  );
}
