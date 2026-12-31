import { useRef, useState, type ChangeEvent, type CompositionEvent, type KeyboardEvent, type Ref, type SyntheticEvent } from 'react';
import { css, cx } from 'styled-system/css';
import { AUTHORED, typeClue, typeWord, wordInCells, type AuthoredEntry, type ClueRefusal, type EntryProblem, type WordRefusal } from '@/domain';
import { useTouchPrimary } from '@/ui/components/keyboard/useTouchPrimary';
import { t } from '@/ui/i18n';
import { button, deep, field, fieldLabel, pastWords } from '@/ui/page/pageStyles';
import { PlainField } from '@/ui/page/PlainField';
import { plainCard } from '@/ui/player/SettingsRow';
import { WordStrip } from './WordStrip';

const card = cx(plainCard, pastWords, css({ padding: '14px 16px 16px' }));
// The real field lies unseen over its cells: the keyboard, the paste and the screen reader are the browser's.
const typed = css({ position: 'absolute', insetInline: 0, top: '-8px', bottom: '-8px', width: '100%', border: 0, padding: 0, fontSize: '16px', opacity: 0, cursor: 'text' });
const cellsPast = css({ marginInline: '-4px', paddingInline: '6px', borderRadius: 'wsRow', bg: 'ws.surfaceSoft' });
const hint = css({ minHeight: '20px', margin: '4px 0 6px', fontSize: '14px', fontWeight: 'bold', lineHeight: '20px', color: 'ws.textMuted' });
const clueLine = css({ position: 'relative', marginBottom: '12px' });
const left = css({ position: 'absolute', right: '12px', top: 0, bottom: 0, display: 'flex', alignItems: 'center', fontSize: '13px', fontWeight: 'bold', color: 'ws.textMuted', pointerEvents: 'none' });
const beforeCount = css({ paddingRight: '82px' });
const FEWEST_CELLS = 5;
const COUNT_FROM = 8;

const KEEP = {
  word: (typed: string): { readonly kept: string; readonly refused?: Said } => {
    const { word, refused } = typeWord(typed);
    return { kept: word, refused };
  },
  clue: (typed: string): { readonly kept: string; readonly refused?: Said } => {
    const { clue, refused } = typeClue(typed);
    return { kept: clue, refused };
  },
};

/** What the page can say about a pair, the server's own refusal included. */
export type Said = EntryProblem | WordRefusal | ClueRefusal | 'refused';

export interface PairWriterProps {
  readonly open: AuthoredEntry;
  readonly problem: EntryProblem | undefined;
  readonly changing: boolean;
  readonly wordField: Ref<HTMLInputElement>;
  /** A problem the page found, said until something else is typed. */
  readonly said?: Said;
  readonly onSay: (problem: Said | undefined) => void;
  readonly onWrite: (part: Partial<AuthoredEntry>) => void;
  readonly onAdd: () => void;
}

/** One word and its clue, written where they will stand; Enter goes on to what is missing, then to the next word. */
export function PairWriter({ open, problem, changing, wordField, said, onSay, onWrite, onAdd }: PairWriterProps) {
  const box = useRef<HTMLDivElement>(null);
  const touch = useTouchPrimary();
  const [writing, setWriting] = useState<'word' | 'clue'>();
  const [caret, setCaret] = useState(0);
  const [composing, setComposing] = useState<Partial<AuthoredEntry>>({});
  const inCells = wordInCells(open.word);
  const count = inCells.letters.length;
  const cursor = Math.min(wordInCells(open.word.slice(0, caret)).letters.length, AUTHORED.maxLetters - 1);
  const clueLeft = AUTHORED.maxClue - open.clue.length;
  const go = (to: 'word' | 'clue') => box.current?.querySelector<HTMLInputElement>(`#authored-${to}`)?.focus();

  const take = (part: 'word' | 'clue', input: HTMLInputElement, unfinished = false) => {
    const { kept, refused } = KEEP[part](input.value);
    const at = KEEP[part](input.value.slice(0, input.selectionStart ?? input.value.length)).kept.length;
    if (!unfinished && input.value !== kept) {
      // Written here, before React does it and sends the caret to the end.
      input.value = kept;
      input.setSelectionRange(at, at);
    }
    setComposing(unfinished ? { [part]: input.value } : {});
    if (part === 'word') setCaret(at);
    // An accent typed before its letter stands alone for a moment.
    onSay(unfinished && refused === 'character' ? undefined : refused);
    onWrite({ [part]: kept });
  };
  const typing = (part: 'word' | 'clue') => ({
    value: composing[part] ?? open[part],
    onChange: (event: ChangeEvent<HTMLInputElement>) => take(part, event.target, (event.nativeEvent as InputEvent).isComposing),
    onCompositionEnd: (event: CompositionEvent<HTMLInputElement>) => take(part, event.currentTarget),
  });

  const goOn = () => {
    onSay(problem);
    if (problem === undefined) {
      onAdd();
      setCaret(0);
    }
    go(problem === 'clue-missing' || problem === 'same-clue' ? 'clue' : 'word');
  };
  const onEnter = (event: KeyboardEvent) => {
    if (event.key !== 'Enter' || event.nativeEvent.isComposing) return;
    event.preventDefault();
    // Going from the word to its empty clue is the way on, nothing is wrong yet.
    if (writing === 'word' && problem === 'clue-missing') go('clue');
    else goOn();
  };
  const follow = (event: SyntheticEvent<HTMLInputElement>) => setCaret(event.currentTarget.selectionStart ?? open.word.length);

  return (
    <div className={card} ref={box}>
      <label className={fieldLabel} htmlFor="authored-word">{t('authored.word')}</label>
      <div className={cellsPast}>
        <WordStrip onCard clue={open.clue.trim() || '?'} word={inCells} writing={writing} cursor={cursor} length={Math.min(AUTHORED.maxLetters, Math.max(FEWEST_CELLS, count + (writing === 'word' ? 1 : 0)))}>
          <PlainField
            ref={wordField} id="authored-word" className={typed} {...typing('word')} autoCorrect="off" autoCapitalize="characters" spellCheck={false} enterKeyHint="next"
            aria-describedby="authored-hint" autoFocus={!touch}
            onSelect={follow} onKeyDown={onEnter} onFocus={() => setWriting('word')} onBlur={() => setWriting(undefined)}
          />
        </WordStrip>
      </div>
      <p id="authored-hint" className={hint} role="status">{said ? t(`authored.hint.${said}`) : null}</p>
      <label className={fieldLabel} htmlFor="authored-clue">{t('authored.clue')}</label>
      <div className={clueLine}>
        <PlainField
          id="authored-clue" className={cx(field, clueLeft <= COUNT_FROM && beforeCount)} {...typing('clue')} maxLength={AUTHORED.maxClue}
          placeholder={t('authored.clue.example')}
          onKeyDown={onEnter} onFocus={() => setWriting('clue')} onBlur={() => setWriting(undefined)}
        />
        {clueLeft <= COUNT_FROM ? <span className={left}>{t('authored.clue.left', { count: clueLeft })}</span> : null}
      </div>
      <button type="button" className={cx(button, deep)} onClick={goOn}>{t(changing ? 'authored.change' : 'authored.add')}</button>
    </div>
  );
}
