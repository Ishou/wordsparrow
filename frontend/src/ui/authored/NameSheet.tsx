import { useState, type FormEvent } from 'react';
import { css, cx } from 'styled-system/css';
import { AuthoredPuzzleError } from '@/application';
import { AUTHORED, nameLeft } from '@/domain';
import { t } from '@/ui/i18n';
import { button, errorText, field, primary, quiet, rowPastWords } from '@/ui/page/pageStyles';
import { PlainField } from '@/ui/page/PlainField';
import { Sheet } from '@/ui/page/Sheet';

const form = css({ display: 'flex', flexDirection: 'column', gap: '12px' });
const row = cx(rowPastWords, css({ display: 'flex', flexWrap: 'wrap', gap: '10px', '& > *': { flex: '1 1 130px', minWidth: 'max-content' } }));

interface NameFormProps {
  readonly name?: string;
  /** Empty takes the name away. */
  readonly save: (name: string) => Promise<void>;
  readonly onClose: () => void;
}

function NameForm({ name = '', save, onClose }: NameFormProps) {
  const [typed, setTyped] = useState(name);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();
  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (busy) return;
    if (typed.trim() === name) return onClose();
    if (nameLeft(typed) < 0) return setError(t('authored.name.long', { count: AUTHORED.maxName }));
    setBusy(true);
    setError(undefined);
    try {
      await save(typed);
      onClose();
    } catch (cause) {
      setError(t(cause instanceof AuthoredPuzzleError && cause.kind === 'gone' ? 'authored.made.gone' : 'authored.name.error'));
      setBusy(false);
    }
  };
  const waiting = { 'aria-disabled': busy || undefined, 'aria-busy': busy || undefined } as const;
  return (
    <form className={form} onSubmit={(event) => void submit(event)}>
      <div>
        <PlainField
          className={field} value={typed} placeholder={t('authored.name.example')} aria-label={t('authored.name.title')} autoCapitalize="sentences" readOnly={busy}
          onChange={(event) => { setTyped(event.target.value); setError(undefined); }} aria-invalid={error !== undefined || undefined} aria-describedby={error ? 'name-error' : undefined}
        />
        {error ? <p id="name-error" role="alert" className={errorText}>{error}</p> : null}
      </div>
      <div className={row}>
        <button type="button" className={cx(button, quiet)} onClick={() => { if (!busy) onClose(); }} {...waiting}>{t('common.cancel')}</button>
        <button type="submit" className={cx(button, primary)} {...waiting}>{t('common.save')}</button>
      </div>
    </form>
  );
}

/** Where an author gives their grid a name, changes it or takes it away. */
export function NameSheet({ open, ...props }: NameFormProps & { readonly open: boolean }) {
  return <Sheet open={open} onClose={props.onClose} title={t('authored.name.title')} description={t('authored.name.text')}><NameForm {...props} /></Sheet>;
}
