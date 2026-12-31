import { Fragment, type ReactNode } from 'react';
import { EnvelopeSimple } from '@phosphor-icons/react';
import { css } from 'styled-system/css';
import type { ArrowDirection } from '@/domain';
import { ArrowIcon } from '@/ui/components/grid/ClueArrowIcon';
import { t } from '@/ui/i18n';
import { SkyPage } from '@/ui/page/SkyPage';
import { settingsCard, SettingsRow } from '@/ui/player/SettingsRow';
import { textCard, TextSection } from './TextPage';
import { TIPS } from './tips';

const stack = css({ display: 'flex', flexDirection: 'column', gap: '18px' });
const arrows = css({ display: 'flex', flexWrap: 'wrap', columnGap: '20px', rowGap: '8px', marginTop: '10px', '& > span': { display: 'flex', alignItems: 'center', gap: '8px', fontWeight: 'bold' }, '& i': { display: 'flex', padding: '6px', borderRadius: 'wsCell', border: '1.5px solid token(colors.ws.controlLine)', bg: 'ws.cell', color: 'ws.cellInk', boxShadow: 'wsOnCard' }, '& svg': { width: '18px', height: '18px' } });
const tips = css({ display: 'flex', flexDirection: 'column', gap: '14px', margin: 0, '& > :not(:last-child)': { paddingBottom: '14px', borderBottom: '1px solid token(colors.ws.line)', lg: { paddingBottom: 0, borderBottom: 'none' } }, '& dt': { fontWeight: 'black' }, '& dd': { margin: 0 }, lg: { display: 'grid', gridTemplateColumns: '1fr 1fr', columnGap: '32px', rowGap: '18px' } });
// Measured in the size of its own text: large words go under their keys.
const keysRoom = css({ containerType: 'inline-size' });
const keys = css({ display: 'grid', gridTemplateColumns: 'auto 1fr', '@container (max-width: 12em)': { gridTemplateColumns: '1fr', '& dt': { flexWrap: 'wrap' }, '& dt:not(:first-child)': { marginTop: '10px' } }, alignItems: 'center', columnGap: '18px', rowGap: '10px', margin: 0, '& dt': { display: 'flex', alignItems: 'center', gap: '4px', marginLeft: '-1px' }, '& dd': { margin: 0, fontWeight: 'bold' } });
const kbd = css({ minWidth: '32px', padding: '3px 9px', border: '1.5px solid token(colors.ws.controlLine)', borderRadius: 'wsLetter', bg: 'ws.surfaceSoft', boxShadow: 'wsOnCard', fontFamily: 'inherit', fontSize: '14.5px', fontWeight: 'black', textAlign: 'center', whiteSpace: 'nowrap' });

function Arrow({ arrow, children }: { readonly arrow: ArrowDirection; readonly children: ReactNode }) {
  return <span><i aria-hidden="true"><ArrowIcon arrow={arrow} /></i>{children}</span>;
}

/** Keys to choose from, or to press `together`. */
function Key({ names, together = false, children }: { readonly names: ReadonlyArray<string>; readonly together?: boolean; readonly children: ReactNode }) {
  return <><dt>{names.map((name, i) => <Fragment key={name}>{together && i > 0 ? <span> + </span> : null}<kbd className={kbd}>{name}</kbd></Fragment>)}</dt><dd>{children}</dd></>;
}

export function AideScreen() {
  return (
    <SkyPage title={t('v2.aide.title')} backTo="/">
      <div className={stack}>
        <div className={textCard}>
          <TextSection heading={t('v2.aide.fill.heading')}>
            <p>{t('v2.aide.fill.body')}</p>
            <p>{t('v2.aide.fill.arrows')}</p>
            <div className={arrows}>
              <Arrow arrow="right">{t('v2.aide.arrows.right')}</Arrow>
              <Arrow arrow="right-down">{t('v2.aide.arrows.down')}</Arrow>
            </div>
          </TextSection>
          <TextSection heading={t('v2.aide.verify.heading')}><p>{t('v2.aide.verify.body')}</p></TextSection>
        </div>
        <div className={textCard}>
          <TextSection heading={t('v2.aide.tips.heading')}>
            <dl className={tips}>{TIPS.map(([title, text]) => <div key={title}><dt>{t(title)}</dt><dd>{t(text)}</dd></div>)}</dl>
          </TextSection>
        </div>
        <div className={textCard}>
          <TextSection heading={t('v2.aide.keyboard.heading')}>
            <div className={keysRoom}><dl className={keys}>
              <Key names={['←', '↑', '↓', '→']}>{t('v2.aide.keyboard.move')}</Key>
              <Key names={[t('v2.aide.kbd.espace')]}>{t('v2.aide.keyboard.turn')}</Key>
              <Key names={['Tab', t('v2.aide.kbd.entree')]}>{t('v2.aide.keyboard.next')}</Key>
              <Key names={[t('v2.aide.kbd.maj'), 'Tab']} together>{t('v2.aide.keyboard.previous')}</Key>
              <Key names={[t('v2.aide.kbd.retour')]}>{t('v2.aide.keyboard.erase')}</Key>
              <Key names={[t('v2.aide.kbd.suppr')]}>{t('v2.aide.keyboard.eraseInPlace')}</Key>
              <Key names={[t('v2.aide.kbd.echap')]}>{t('v2.aide.keyboard.leave')}</Key>
            </dl></div>
          </TextSection>
        </div>
        <div className={textCard}>
          <TextSection heading={t('v2.aide.multi.heading')}><p>{t('v2.aide.multi.body')}</p></TextSection>
          <TextSection heading={t('v2.aide.install.heading')}><p>{t('v2.aide.install.body')}</p></TextSection>
        </div>
        <ul className={settingsCard}>
          <SettingsRow icon={EnvelopeSimple} tone="sable" href="mailto:contact@wordsparrow.io" label={t('v2.reglages.help.contact')} sub="contact@wordsparrow.io" />
        </ul>
      </div>
    </SkyPage>
  );
}
