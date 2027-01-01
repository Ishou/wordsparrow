import { useId, type CSSProperties } from 'react';
import { css } from 'styled-system/css';
import { NAME_SMALL, type NameDrawing } from './nameSmall';
import { SparrowShapes } from './SparrowShapes';

export interface SparrowMarkProps {
  readonly size?: number;
}

export function SparrowMark({ size = 64 }: SparrowMarkProps) {
  return (
    <svg width={size} height={size} viewBox="-27.5 -28 52 52" style={{ flex: 'none' }} aria-hidden="true">
      <SparrowShapes tail="var(--colors-ws-sky-text)" />
    </svg>
  );
}

// The box stops at the baseline, so that the capitals are what gets centred: the « p » hangs out of it.
const name = css({ flex: 'none', display: 'block', overflow: 'visible' });
const FORCED = '@media (forced-colors: active)';
const word = css({ fill: 'ws.skyText', [FORCED]: { fill: 'currentColor' } });
const sparrow = css({ fill: 'ws.skyAccent', [FORCED]: { fill: 'currentColor' } });
const plainWhenAsked = { _strongContrast: { display: 'none' }, [FORCED]: { display: 'none' } } as const;
const wordFeathers = css({ fill: 'ws.skyTextFeather', ...plainWhenAsked });
const sparrowFeathers = css({ fill: 'ws.skyAccentFeather', ...plainWhenAsked });

export interface WordmarkProps {
  /** Height of the capitals, in px: the name is 9.6 times as wide. */
  readonly size?: number;
  readonly drawing?: NameDrawing;
}

/** The name as a drawing, for the sky and the page; whoever shows it says it. */
export function Wordmark({ size = 15, drawing = NAME_SMALL }: WordmarkProps) {
  const id = useId();
  return (
    <svg className={name} width={Math.round((drawing.width * size) / 70) / 10} height={size} viewBox={`0 -700 ${drawing.width} 700`} aria-hidden="true" data-name="">
      <path id={`${id}w`} className={word} d={drawing.word} />
      <path id={`${id}s`} className={sparrow} d={drawing.sparrow} />
      <path className={sparrow} d={drawing.arrow} />
      <clipPath id={`${id}W`}><use href={`#${id}w`} /></clipPath>
      <clipPath id={`${id}S`}><use href={`#${id}s`} /></clipPath>
      <path className={wordFeathers} clipPath={`url(#${id}W)`} d={drawing.wordFeathers} />
      <path className={sparrowFeathers} clipPath={`url(#${id}S)`} d={drawing.sparrowFeathers} />
    </svg>
  );
}

export interface LockupProps {
  readonly orientation?: 'horizontal' | 'vertical';
  readonly iconSize?: number;
  readonly nameSize?: number;
  readonly drawing?: NameDrawing;
  readonly gap?: number;
}

export function Lockup({ orientation = 'horizontal', iconSize = 33, nameSize, drawing, gap = 7 }: LockupProps) {
  const wrap: CSSProperties = {
    display: 'inline-flex',
    flexDirection: orientation === 'vertical' ? 'column' : 'row',
    alignItems: 'center',
    gap,
  };
  return (
    <span style={wrap} role="img" aria-label="WordSparrow" lang="en">
      <SparrowMark size={iconSize} />
      <Wordmark size={nameSize} drawing={drawing} />
    </span>
  );
}
