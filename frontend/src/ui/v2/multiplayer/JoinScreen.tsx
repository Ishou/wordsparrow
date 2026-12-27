import { useRef, useState, type FormEvent } from 'react';
import { useNavigate } from '@tanstack/react-router';
import { ArrowLeft, ClipboardText } from '@phosphor-icons/react';
import { css } from 'styled-system/css';
import { LOBBY_CODE_PATTERN, readPastedLobbyCode } from '@/domain/game/lobbyCode';
import { t, type MessageKey } from '@/ui/i18n';
import { BackLink } from '../BackLink';
import { SkipLink } from '../SkipLink';
import { JoinCodeField } from './JoinCodeField';

const focusRing = { outline: '3px solid token(colors.ws.focus)', outlineOffset: '2px' };

const page = css({
  height: '100%',
  overflowY: 'auto',
  bgImage: 'linear-gradient(token(colors.ws.skyTop), token(colors.ws.skyMid) 90px, token(colors.ws.pageTop) 200px, token(colors.ws.pageBottom))',
  fontFamily: 'wsUi',
  color: 'ws.text',
});
const column = css({
  maxWidth: '560px',
  marginInline: 'auto',
  padding: 'calc(env(safe-area-inset-top) + 22px) 22px calc(env(safe-area-inset-bottom) + 24px)',
  lg: { paddingTop: '40px', paddingInline: 0 },
});
const header = css({ display: 'flex', alignItems: 'center', gap: '12px', marginBottom: '20px' });
const back = css({
  flex: 'none',
  width: '44px',
  height: '44px',
  display: 'flex',
  alignItems: 'center',
  justifyContent: 'center',
  borderRadius: '22px',
  bg: 'color-mix(in srgb, token(colors.ws.surface) 72%, transparent)',
  color: 'ws.text',
  _hover: { bg: 'ws.surface' },
  _focusVisible: focusRing,
});
const title = css({ margin: 0, fontFamily: 'wsDisplay', fontSize: '28px', fontWeight: 'semibold', color: 'ws.skyText' });
const card = css({ bg: 'ws.surface', borderRadius: '22px', padding: '20px 18px 18px', boxShadow: '0 6px 18px -8px rgba(33,75,64,.28)' });
const hint = css({ margin: 0, fontSize: '15.5px', fontWeight: 'semibold', lineHeight: '1.5' });
const errorText = css({ margin: '0 0 14px', fontSize: '14px', fontWeight: 'bold', lineHeight: '1.4', color: 'ws.danger' });
const button = css({
  width: '100%',
  border: 0,
  fontFamily: 'inherit',
  fontWeight: 'black',
  cursor: 'pointer',
  _focusVisible: focusRing,
});
const submit = css({
  minHeight: '54px',
  borderRadius: '18px',
  fontSize: '17px',
  bg: 'ws.action',
  color: 'ws.onAction',
  _disabled: {
    bg: 'color-mix(in srgb, token(colors.ws.textMuted) 12%, token(colors.ws.surfaceSoft))',
    color: 'ws.textMuted',
    cursor: 'not-allowed',
  },
});
const paste = css({
  minHeight: '50px',
  marginTop: '10px',
  display: 'flex',
  alignItems: 'center',
  justifyContent: 'center',
  gap: '9px',
  borderRadius: '16px',
  fontSize: '16px',
  bg: 'ws.surfaceSoft',
  color: 'ws.text',
});
const footnote = css({ margin: '18px 4px 0', fontSize: '14px', fontWeight: 'bold', lineHeight: '1.45' });
const srOnly = css({ srOnly: true });

const HINT_ID = 'join-hint';
const ERROR_ID = 'join-error';

/** Where a player types or pastes a game code; `/join/$code` then finds the game. */
export function JoinScreen() {
  const navigate = useNavigate();
  const inputRef = useRef<HTMLInputElement>(null);
  const [code, setCode] = useState('');
  const [error, setError] = useState<MessageKey | null>(null);
  const [pasted, setPasted] = useState(false);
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
    if (LOBBY_CODE_PATTERN.test(code)) void navigate({ to: '/join/$code', params: { code } });
  };

  return (
    <div className={page} lang="fr">
      <SkipLink />
      <div className={column}>
        <header className={header}>
          <BackLink to="/" className={back}>
            <ArrowLeft size={21} weight="bold" aria-hidden="true" />
            <span className={srOnly}>{t('join.back')}</span>
          </BackLink>
          <h1 className={title}>{t('join.title')}</h1>
        </header>
        <main id="main-content" tabIndex={-1}>
          <form className={card} onSubmit={onSubmit} autoComplete="off">
            <p id={HINT_ID} className={hint}>{t('join.hint')}</p>
            <JoinCodeField
              value={code}
              onChange={changeCode}
              onProblem={(problem) => fail(`join.error.${problem}`)}
              errorId={error != null ? ERROR_ID : undefined}
              hintId={HINT_ID}
              inputRef={inputRef}
            />
            {error != null ? <p id={ERROR_ID} className={errorText} role="alert">{t(error)}</p> : null}
            <button type="submit" className={`${button} ${submit}`} disabled={!LOBBY_CODE_PATTERN.test(code)}>
              {t('join.submit')}
            </button>
            {canPaste ? (
              <button type="button" className={`${button} ${paste}`} onClick={() => void onPasteClick()}>
                <ClipboardText size={19} weight="bold" aria-hidden="true" />
                {t('join.paste')}
              </button>
            ) : null}
            <p role="status" className={srOnly}>{pasted ? t('join.pasted') : ''}</p>
          </form>
          <p className={footnote}>{t('join.noAccount')}</p>
        </main>
      </div>
    </div>
  );
}
