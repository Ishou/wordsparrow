import { css, cx } from 'styled-system/css';
import type { SolutionPart } from '@/application/analytics';
import { wordsNotReady } from '@/design-system/notReady';
import { focusable, sinks } from '@/ui/home/homeStyles';
import { t } from '@/ui/i18n';
import { button, deep, errorText, quiet } from '@/ui/page/pageStyles';
import { Sheet } from '@/ui/page/Sheet';
import type { SolutionStep } from './useSolution';

const noMargin = css({ '&&': { margin: 0 } });
const choices = css({ display: 'grid', gridTemplateColumns: 'repeat(3, minmax(0, 1fr))', gap: '10px', marginInline: '-4px' });
const choice = cx(css({ '--veil': 'token(colors.ws.action)', display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '10px', minWidth: 0, padding: '16px 8px 14px', textWrap: 'balance', border: 0, borderRadius: 'wsCardSmall', bg: 'ws.surfaceSoft', color: 'ws.text', fontFamily: 'wsUi', fontSize: '14px', fontWeight: 'black', lineHeight: '18px', textAlign: 'center', cursor: 'pointer' }), wordsNotReady);
const picture = css({ width: '56px', height: '56px', '& .off': { fill: 'ws.surface', stroke: 'ws.textMuted' }, '& .on': { fill: 'ws.markerSoft', stroke: 'ws.onMarkerSoft' }, '& .dot': { fill: 'ws.onMarkerSoft' }, '@media (forced-colors: active)': { '& .off': { fill: 'Canvas', stroke: 'CanvasText' }, '& .on': { fill: 'Highlight', stroke: 'CanvasText' } } });

const SHOWS: Record<SolutionPart, (i: number) => boolean> = { letter: (i) => i === 4, word: (i) => i >= 3 && i <= 5, grid: () => true };
const NINE = Array.from({ length: 9 }, (_, i) => i);

function Picture({ part }: { readonly part: SolutionPart }) {
  return (
    <svg className={picture} viewBox="0 0 56 56" aria-hidden="true">
      {NINE.map((i) => {
        const [x, y] = [(i % 3) * 19 + 1, Math.floor(i / 3) * 19 + 1];
        const on = SHOWS[part](i);
        return <g key={i}><rect className={on ? 'on' : 'off'} x={x} y={y} width="16" height="16" rx="4" />{on ? <circle className="dot" cx={x + 11.5} cy={y + 4.5} r="1.8" /> : null}</g>;
      })}
    </svg>
  );
}

const WORDS = {
  choose: { title: 'play.reveal.title', text: 'play.reveal.text' },
  confirm: { title: 'play.solution.ask.title', text: 'play.solution.ask.text' },
  tomorrow: { title: 'play.solution.tomorrow.title', text: 'play.solution.tomorrow.text' },
  notYours: { title: 'play.solution.notYours.title', text: 'play.solution.notYours.text' },
  replaced: { title: 'play.solution.replaced.title', text: 'play.solution.replaced.text' },
} as const;

// The button that was pressed goes with the step before.
const takeFocus = (element: HTMLElement | null) => element?.focus();

export interface SolutionSheetProps {
  readonly step: SolutionStep;
  readonly state: 'idle' | 'waiting' | 'failed';
  /** The player already knows what help costs. */
  readonly helped: boolean;
  readonly onChoose: (part: SolutionPart) => void;
  readonly onShowGrid: () => void;
  readonly onOpenNewGrid: () => void;
  readonly onClose: () => void;
  readonly finalFocusEl: () => HTMLElement | null;
}

/** What to take from the solution; the whole grid asks once more, so that nobody sees it by accident (ADR-0135). */
export function SolutionSheet({ step, state, helped, onChoose, onShowGrid, onOpenNewGrid, onClose, finalFocusEl }: SolutionSheetProps) {
  const { title, text } = WORDS[step ?? 'choose'];
  const waiting = state === 'waiting';
  const main = step === 'confirm'
    ? { label: t(waiting ? 'common.loading' : 'play.solution.show'), onClick: onShowGrid }
    : step === 'replaced' ? { label: t('play.solution.replaced.open'), onClick: onOpenNewGrid } : { label: t('play.solution.continue'), onClick: onClose };
  return (
    <Sheet open={step !== null} onClose={onClose} finalFocusEl={finalFocusEl} title={t(title)} description={step === 'choose' && helped ? undefined : <span role="status">{t(text)}</span>}>
      {state === 'failed' ? <p className={cx(errorText, noMargin)} role="alert">{t('play.solution.error')}</p> : null}
      {step === 'choose' ? (
        <div className={choices} aria-busy={waiting || undefined}>
          {(['letter', 'word', 'grid'] as const).map((part) => (
            <button key={part} type="button" className={cx(choice, sinks, focusable)} aria-disabled={waiting || undefined} aria-busy={waiting || undefined} onClick={waiting ? undefined : () => onChoose(part)}><Picture part={part} />{t(`play.reveal.${part}`)}</button>
          ))}
        </div>
      ) : (
        // The second tap of a double tap lands where the choice was: it must not be the second press.
        <button key={step} ref={takeFocus} type="button" className={cx(button, deep)} onClick={(event) => { if (!waiting && event.detail < 2) main.onClick(); }} aria-disabled={waiting || undefined} aria-busy={waiting || undefined}>{main.label}</button>
      )}
      {step === 'tomorrow' || step === 'notYours' ? null : <button type="button" className={cx(button, quiet)} onClick={onClose}>{t('play.solution.continue')}</button>}
    </Sheet>
  );
}
