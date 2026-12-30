import { useEffect, useRef, useState, type FormEvent } from 'react';
import { PencilSimple } from '@phosphor-icons/react';
import { css, cx } from 'styled-system/css';
import { InvalidDisplayNameError } from '@/application/auth';
import { t } from '@/ui/i18n';
import { button, errorText, field, fieldLabel, pastWords, primary, quiet, roundButton, rowPastWords } from '@/ui/page/pageStyles';
import { PlainField } from '@/ui/page/PlainField';
import { focusable } from '@/ui/home/homeStyles';
import { PlayerName, type PlayerNameProps } from './PlayerCard';
import { plainCard } from './SettingsRow';

const line = css({ display: 'flex', alignItems: 'center', gap: '12px', '& > :first-child': { minWidth: 0 } });
const form = css({ padding: '18px' });
const actions = css({ display: 'flex', gap: '10px', marginTop: '12px' });

export interface PseudonymCardProps extends PlayerNameProps {
  readonly onSave: (pseudonym: string) => Promise<void>;
}

/** The player's name, changed in place. */
export function PseudonymCard({ displayName, subscriber, waited, level, onSave }: PseudonymCardProps) {
  const [draft, setDraft] = useState<string | null>(null);
  const [edited, setEdited] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const input = useRef<HTMLInputElement>(null);
  const pencil = useRef<HTMLButtonElement>(null);
  const wasEditing = useRef(false);
  const editing = draft !== null;

  useEffect(() => {
    if (editing) input.current?.focus();
    else if (wasEditing.current) pencil.current?.focus();
    wasEditing.current = editing;
  }, [editing]);

  const open = () => {
    setDraft(displayName);
    setEdited(true);
  };
  const close = () => {
    if (saving) return;
    setDraft(null);
    setError(null);
  };
  const save = async (event: FormEvent) => {
    event.preventDefault();
    const pseudonym = draft?.trim() ?? '';
    if (pseudonym === displayName) return close();
    setSaving(true);
    setError(null);
    try {
      await onSave(pseudonym);
      setDraft(null);
    } catch (cause) {
      setError(cause instanceof InvalidDisplayNameError ? t('v2.compte.name.invalid') : t('v2.compte.name.updateFailed'));
    } finally {
      setSaving(false);
    }
  };

  if (!editing) {
    return (
      <section className={line}>
        <PlayerName displayName={displayName} subscriber={subscriber} waited={waited && !edited} level={level} />
        <button ref={pencil} type="button" className={cx(roundButton, focusable)} onClick={open} aria-label={t('v2.compte.aria.editPseudonym')}>
          <PencilSimple size={21} weight="bold" aria-hidden="true" />
        </button>
      </section>
    );
  }
  return (
    <form className={cx(plainCard, form, pastWords)} onSubmit={(event) => void save(event)} onKeyDown={(event) => { if (event.key === 'Escape') close(); }}>
      <label className={fieldLabel} htmlFor="pseudonym">{t('v2.compte.aria.pseudonym')}</label>
      <PlainField ref={input} id="pseudonym" className={field} value={draft} onChange={(event) => setDraft(event.target.value)} maxLength={40} disabled={saving} aria-invalid={error !== null || undefined} aria-describedby={error ? 'pseudonym-error' : undefined} />
      {error ? <p id="pseudonym-error" role="alert" className={errorText}>{error}</p> : null}
      <div className={cx(actions, rowPastWords)}>
        <button type="submit" className={cx(button, primary)} disabled={saving || draft.trim().length === 0} aria-busy={saving || undefined}>{t('common.save')}</button>
        <button type="button" className={cx(button, quiet)} onClick={close} disabled={saving} aria-busy={saving || undefined}>{t('common.cancel')}</button>
      </div>
    </form>
  );
}
