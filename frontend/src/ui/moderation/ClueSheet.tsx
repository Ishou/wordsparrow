import { useEffect, useRef, useState } from 'react';
import { Link } from '@tanstack/react-router';
import { css, cx } from 'styled-system/css';
import { ClueWithoutOneWord, LastClueForbidden, type ClueOwner, type CorrectionClient, type CorrectionPreview, type WordClue } from '@/application/correction';
import { t, type MessageKey } from '@/ui/i18n';
import { veil } from '@/ui/home/homeStyles';
import { useBackDismiss } from '@/ui/lib/useBackDismiss';
import { button, danger, errorText, field, fieldLabel, primary, quiet, textButton } from '@/ui/page/pageStyles';
import { PlainField } from '@/ui/page/PlainField';
import { Sheet } from '@/ui/page/Sheet';
import { apart, dangerWords, footRow, muted } from './reportStyles';
import { useStepFocus } from './useStepFocus';

const writing = css({ height: 'auto', minHeight: '78px', paddingBlock: '12px', resize: 'none', lineHeight: '25px' });
const impact = css({ minHeight: '20px' });
const others = css({ '--under': '0px', listStyle: 'none', margin: '0 -12px', padding: 0, maxHeight: '220px', overflowY: 'auto' });
const other = cx(veil, css({ '--veil': 'token(colors.ws.action)', position: 'relative', isolation: 'isolate', display: 'block', width: '100%', minHeight: '44px', padding: '8px 12px', border: 0, borderRadius: 'wsRow', bg: 'transparent', color: 'inherit', fontFamily: 'inherit', fontSize: '16px', lineHeight: '22px', textAlign: 'left', cursor: 'pointer', '&[aria-pressed=true]': { bg: 'ws.surfaceSoft', fontWeight: 'bold' } }));

const fold = (s: string) => s.trim().toUpperCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
const total = (p: CorrectionPreview | null) => (p ? p.affectedDailies + p.affectedSolo : null);

const WITHOUT_ONE_WORD = { absent: 'reports.clue.absent', several: 'reports.clue.several', corrected: 'reports.clue.corrected' } as const satisfies Record<ClueWithoutOneWord['reason'], MessageKey>;

export type Done = 'corrected' | 'deleted' | 'blocked';

/** One clue under the finger: its words ready to be changed, and further down what destroys. Without its word, only the words of the clue can change. */
export function ClueSheet({ clue, owner, gridToOpen, correctionClient, open, onClose, onDone, finalFocusEl }: {
  readonly clue: string;
  readonly owner: ClueOwner;
  /** A grid to look at, when there is one to open. */
  readonly gridToOpen?: string;
  readonly correctionClient: CorrectionClient;
  readonly open: boolean;
  readonly onClose: () => void;
  readonly finalFocusEl: () => HTMLElement | null;
  readonly onDone: (done: Done, correctionId: string, text?: string) => void;
}) {
  const { wordText: word, puzzleId } = owner;
  const [asks, setAsks] = useState<'edit' | 'delete' | 'block'>('edit');
  const [text, setText] = useState(clue);
  const [typed, setTyped] = useState('');
  const [uses, setUses] = useState<CorrectionPreview | null>(null);
  const [unclear, setUnclear] = useState<string | null>(null);
  const [blocked, setBlocked] = useState<CorrectionPreview | null>(null);
  const [choices, setChoices] = useState<readonly WordClue[] | 'loading' | 'failed' | null>(null);
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);
  const atEnd = useRef(false);
  useBackDismiss(open, onClose);
  useStepFocus(asks);
  useEffect(() => {
    if (!open) return;
    atEnd.current = false;
    setAsks('edit'); setText(clue); setTyped(''); setFailure(null); setChoices(null); setBlocked(null); setUnclear(null);
    correctionClient.previewCorrection(clue, word ? { wordText: word } : { puzzleId: puzzleId! }).then(setUses, (error) => { setUses(null); if (error instanceof ClueWithoutOneWord) setUnclear(t(WITHOUT_ONE_WORD[error.reason])); });
  }, [open, clue, word, puzzleId, correctionClient]);

  const run = async (done: Done, act: () => Promise<{ readonly correctionId: string }>) => {
    if (busy) return;
    setBusy(true);
    setFailure(null);
    try {
      const { correctionId } = await act();
      onDone(done, correctionId, done === 'corrected' ? text.trim() : undefined);
      onClose();
    } catch (error) {
      setFailure(t(error instanceof LastClueForbidden ? 'reports.clue.only' : error instanceof ClueWithoutOneWord ? WITHOUT_ONE_WORD[error.reason] : 'reports.failed'));
    } finally {
      setBusy(false);
    }
  };
  const changed = text.trim() !== '' && text.trim() !== clue && !unclear;
  const save = () => { if (changed) void run('corrected', () => correctionClient.submitCorrection({ kind: 'replace', oldClueText: clue, newClueText: text.trim(), ...owner })); };
  const showChoices = () => {
    if (choices !== null || !word) return setChoices(null);
    setChoices('loading');
    correctionClient.listWordClues(word).then((found) => setChoices(found.filter((c) => c.text !== clue)), () => setChoices('failed'));
  };
  const askBlock = () => {
    setAsks('block');
    setFailure(null);
    if (word) correctionClient.previewBlocklist(word).then(setBlocked, () => setFailure(t('reports.block.failed')));
  };
  const error = failure ? <p className={errorText} role="alert">{failure}</p> : null;
  const back = <button type="button" className={cx(button, quiet)} onClick={() => { setAsks('edit'); setFailure(null); }} disabled={busy}>{t('reports.cancel')}</button>;
  const used = total(uses);

  return (
    <Sheet
      open={open}
      onClose={() => { if (!busy) onClose(); }}
      title={asks === 'edit' ? word ?? t('reports.clue.title') : asks === 'delete' ? t('reports.delete.title') : t('reports.block.title', { word: word! })}
      description={asks === 'edit' ? undefined : asks === 'delete' ? t('reports.delete.sub', { clue }) : blocked ? t('reports.block.sub', { count: total(blocked)! }) : undefined}
      finalFocusEl={finalFocusEl}
      testId="clue-sheet"
    >
      {asks === 'edit' ? (
        <>
          <div>
            <label className={fieldLabel} htmlFor="clue-text">{t('reports.clue.label')}</label>
            <textarea id="clue-text" className={cx(field, writing)} rows={2} maxLength={512} value={text} onChange={(e) => setText(e.target.value)} onFocus={(e) => { if (!atEnd.current) e.target.setSelectionRange(text.length, text.length); atEnd.current = true; }} enterKeyHint="done" onKeyDown={(e) => { if (e.key === 'Enter' && !e.nativeEvent.isComposing) { e.preventDefault(); save(); } }} />
          </div>
          <p className={cx(muted, impact)} role="status">{unclear ?? (used === null ? '' : used === 0 ? t('reports.clue.unused') : t('reports.clue.used', { count: used }))}</p>
          {error}
          <button type="button" className={cx(button, primary)} onClick={save} disabled={!changed || busy} aria-busy={busy || undefined}>{t('reports.clue.save')}</button>
          {word ? <button type="button" className={textButton} aria-expanded={choices !== null} onClick={showChoices}>{t('reports.clue.others')}</button> : null}
          {choices === null ? null : choices === 'loading' ? <p className={muted} role="status">{t('reports.clue.others.loading')}</p> : choices === 'failed' ? <p className={errorText} role="alert">{t('reports.clue.others.failed')}</p> : choices.length === 0 ? <p className={muted}>{t('reports.clue.others.none')}</p> : (
            <ul className={others}>{choices.map((c) => <li key={c.text}><button type="button" className={other} aria-pressed={text === c.text} onClick={() => setText(c.text)}>{c.text}</button></li>)}</ul>
          )}
          {word || gridToOpen ? <div className={apart}>
            {gridToOpen ? <Link to="/play" search={{ grille: gridToOpen }} className={cx(textButton, css({ display: 'inline-flex', alignItems: 'center' }))}>{t('reports.clue.open')}</Link> : null}
            {word ? <button type="button" className={cx(textButton, dangerWords)} onClick={() => { setAsks('delete'); setFailure(null); }}>{t('reports.delete')}</button> : null}
            {word ? <button type="button" className={cx(textButton, dangerWords)} onClick={askBlock}>{t('reports.block')}</button> : null}
          </div> : null}
        </>
      ) : asks === 'delete' ? (
        <>
          {error}
          <div className={footRow}>{back}<button type="button" className={cx(button, danger)} disabled={busy} aria-busy={busy || undefined} onClick={() => void run('deleted', () => correctionClient.submitCorrection({ kind: 'forbid_clue', oldClueText: clue, wordText: word! }))}>{t('reports.delete.confirm')}</button></div>
        </>
      ) : (
        <>
          <div>
            <label className={fieldLabel} htmlFor="block-word">{t('reports.block.retype')}</label>
            <PlainField id="block-word" className={field} value={typed} onChange={(e) => setTyped(e.target.value)} />
          </div>
          {error}
          <div className={footRow}>{back}<button type="button" className={cx(button, danger)} disabled={busy || !blocked || fold(typed) !== fold(word!)} aria-busy={busy || undefined} onClick={() => void run('blocked', () => correctionClient.blocklistWord({ kind: 'blocklist_word', wordText: word! }))}>{t('reports.block.confirm')}</button></div>
        </>
      )}
    </Sheet>
  );
}
