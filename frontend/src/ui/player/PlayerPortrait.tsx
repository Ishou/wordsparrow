import { User } from '@phosphor-icons/react';
import { css, cva, cx } from 'styled-system/css';
import { playerInitial } from '@/ui/lib/playerColor';

const letter = css({ bg: 'ws.avatar', color: 'ws.onAvatar', fontFamily: 'wsDisplay', fontWeight: 'semibold' });
const nobody = css({ color: 'ws.text' });
const circle = cva({
  base: { display: 'flex', alignItems: 'center', justifyContent: 'center', flex: 'none', borderRadius: '50%' },
  variants: { size: { bar: { width: '44px', height: '44px', fontSize: '21px' }, card: { width: '68px', height: '68px', fontSize: '32px' } } },
});

/** The player, wherever the site shows them: the first letter of their name, or a silhouette without an account. */
export function PlayerPortrait({ name, size, className }: { readonly name?: string; readonly size: 'bar' | 'card'; readonly className?: string }) {
  return (
    <span className={cx(circle({ size }), name ? letter : nobody, className)} aria-hidden="true">
      {name ? playerInitial(name) : <User size={size === 'bar' ? 22 : 34} weight="bold" />}
    </span>
  );
}
