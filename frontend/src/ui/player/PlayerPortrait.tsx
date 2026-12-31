import { User } from '@phosphor-icons/react';
import { css, cva, cx } from 'styled-system/css';
import { playerInitial } from '@/ui/lib/playerColor';

const letter = css({ boxShadow: 'inset 0 0 0 3px token(colors.ws.surface), calc(var(--paper-side) * 2px) 3px 0 token(colors.ws.shade)', bg: 'ws.avatar', color: 'ws.onAvatar', fontFamily: 'wsDisplay', fontWeight: 'semibold' });
const nobody = css({ color: 'ws.text' });
const tile = cva({
  base: { display: 'flex', alignItems: 'center', justifyContent: 'center', flex: 'none' },
  variants: { size: { bar: { width: '44px', height: '44px', borderRadius: '13px', fontSize: '21px' }, card: { width: '68px', height: '68px', borderRadius: '18px', fontSize: '32px' } } },
});

/** The player, wherever the site shows them: the first letter of their name, or a silhouette without an account. */
export function PlayerPortrait({ name, size, className }: { readonly name?: string; readonly size: 'bar' | 'card'; readonly className?: string }) {
  return (
    <span className={cx(tile({ size }), name ? letter : nobody, className)} aria-hidden="true">
      {name ? playerInitial(name) : <User size={size === 'bar' ? 22 : 34} weight="bold" />}
    </span>
  );
}
