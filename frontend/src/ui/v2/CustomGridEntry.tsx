import { useState } from 'react';
import { Link } from '@tanstack/react-router';
import { CaretRight, GridNine, Lock } from '@phosphor-icons/react';
import { css, cx } from 'styled-system/css';
import { t } from '@/ui/i18n';
import { AbonnementSheet } from './AbonnementSheet';
import { card, chevron, mid, rowMeta, rowTitle } from './listRowStyles';
import { useCapabilityGate } from './useCapabilityGate';

const tile = css({ flex: 'none', width: '40px', height: '40px', borderRadius: '12px', bg: 'ws.jade', color: 'ws.jadeInk', display: 'flex', alignItems: 'center', justifyContent: 'center' });
const button = css({ border: 'none', font: 'inherit' });

/** Way in to a custom solo grid; a player without the subscription learns it is part of it. */
export function CustomGridEntry() {
  const denied = useCapabilityGate('grilles:generate') === 'denied';
  const [sheetOpen, setSheetOpen] = useState(false);
  const Trailing = denied ? Lock : CaretRight;
  const inner = (
    <>
      <span className={tile}><GridNine size={20} weight="fill" aria-hidden="true" /></span>
      <span className={mid}>
        <span className={cx(rowTitle, css({ display: 'block' }))}>{t('v2.custom.title')}</span>
        <span className={cx(rowMeta, css({ display: 'block' }))}>{t(denied ? 'v2.custom.entry.locked' : 'v2.custom.entry.open')}</span>
      </span>
      <Trailing className={chevron} size={18} weight="bold" aria-hidden="true" />
    </>
  );
  if (!denied) return <Link to="/sur-mesure" className={card}>{inner}</Link>;
  return (
    <>
      <button type="button" className={cx(card, button)} onClick={() => setSheetOpen(true)}>{inner}</button>
      <AbonnementSheet open={sheetOpen} context="generate" onClose={() => setSheetOpen(false)} />
    </>
  );
}
