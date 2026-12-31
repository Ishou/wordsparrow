import { useRef, useState, type FormEvent } from 'react';
import { useNavigate } from '@tanstack/react-router';
import { css, cx } from 'styled-system/css';
import { readPaperNumber } from '@/application';
import { t } from '@/ui/i18n';
import { button, errorText, primary } from '@/ui/page/pageStyles';
import { PlainField } from '@/ui/page/PlainField';
import { SkyPage } from '@/ui/page/SkyPage';
import { plainCard } from '@/ui/player/SettingsRow';

const card = cx(plainCard, css({ padding: '20px 18px 18px' }));
const hint = css({ margin: 0, fontSize: '16px', lineHeight: '24px' });
const field = css({
  display: 'block', width: '100%', height: '58px', margin: '18px 0 16px', padding: 0, border: 0, borderRadius: 'wsCodeBox', bg: 'ws.surfaceSoft', color: 'ws.text', fontFamily: 'wsDisplay', fontSize: '26px', fontWeight: 'semibold', textAlign: 'center', outline: 'none',
  boxShadow: 'inset 0 0 0 2px color-mix(in srgb, token(colors.ws.textMuted) 63%, token(colors.ws.surfaceSoft))',
  _focus: { boxShadow: 'inset 0 0 0 3px token(colors.ws.action)' },
  '@media (forced-colors: active)': { border: '1px solid CanvasText', _focus: { outline: '3px solid Highlight' } },
});
const alert = css({ margin: '0 0 14px' });
const footnote = css({ margin: '16px 3px 0', fontSize: '15px', fontWeight: 'bold', lineHeight: '21px' });

/** Where the number of a printed sheet is typed; its QR code leads past this page. */
export function PaperNumberScreen() {
  const navigate = useNavigate();
  const input = useRef<HTMLInputElement>(null);
  const [text, setText] = useState('');
  const [missing, setMissing] = useState(false);
  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (readPaperNumber(text) === null) {
      setMissing(true);
      input.current?.focus();
    } else void navigate({ to: '/papier/$number', params: { number: text } });
  };
  return (
    <SkyPage title={t('paper.title')} backTo="/">
      <form className={card} onSubmit={submit} autoComplete="off" noValidate>
        <p id="paper-hint" className={hint}>{t('paper.hint')}</p>
        <PlainField
          ref={input}
          className={field}
          value={text}
          onChange={(event) => {
            setText(event.target.value.replace(/\D/g, '').replace(/^0+/, '').slice(0, 4));
            setMissing(false);
          }}
          aria-label={t('paper.field')}
          aria-describedby={missing ? 'paper-error paper-hint' : 'paper-hint'}
          aria-invalid={missing || undefined}
          inputMode="numeric"
          enterKeyHint="go"
        />
        {missing ? <p id="paper-error" className={cx(errorText, alert)} role="alert">{t('paper.missing')}</p> : null}
        <button type="submit" className={cx(button, primary)}>{t('paper.submit')}</button>
      </form>
      <p className={footnote}>{t('paper.noAccount')}</p>
    </SkyPage>
  );
}
