import { Lightbulb } from '@phosphor-icons/react';
import { cx } from 'styled-system/css';
import { focusable } from '@/ui/home/homeStyles';
import { t } from '@/ui/i18n';
import { useIsDesktop } from '@/ui/lib/useIsDesktop';
import { button, quiet, roundButton } from '@/ui/page/pageStyles';

/** Gives letters of the solution: at once, or after a question. */
export function RevealButton({ gives, onClick }: { readonly gives: 'choice' | 'letter'; readonly onClick: () => void }) {
  const isDesktop = useIsDesktop();
  const label = t(gives === 'letter' ? 'play.reveal.nextLetter' : 'play.reveal');
  return (
    <button type="button" className={isDesktop ? cx(button, quiet) : cx(roundButton, focusable)} onClick={onClick} onMouseDown={(event) => event.preventDefault()} aria-label={label} aria-haspopup={gives === 'choice' ? 'dialog' : undefined}>
      <Lightbulb size={20} weight="fill" aria-hidden="true" />
      {isDesktop ? label : null}
    </button>
  );
}
