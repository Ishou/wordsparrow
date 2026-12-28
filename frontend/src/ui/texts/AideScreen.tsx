import { Fragment, type ReactNode } from 'react';
import { EnvelopeSimple } from '@phosphor-icons/react';
import { css } from 'styled-system/css';
import type { ArrowDirection } from '@/domain';
import { ArrowIcon } from '@/ui/components/grid/ClueArrowIcon';
import { t } from '@/ui/i18n';
import { SkyPage } from '@/ui/page/SkyPage';
import { settingsCard, SettingsRow } from '@/ui/player/SettingsRow';
import { textCard, TextSection } from './TextPage';

const stack = css({ display: 'flex', flexDirection: 'column', gap: '18px' });
const line = css({ display: 'flex', alignItems: 'center', gap: '14px', fontWeight: 'bold', lineHeight: '22px', '& + &': { marginTop: '12px' } });
const cells = css({ display: 'flex', flex: 'none', gap: '2px', marginLeft: '-1px' });
const clue = css({ display: 'flex', alignItems: 'center', justifyContent: 'center', width: '46px', height: '46px', borderRadius: '8px', bg: 'ws.jadeInk', color: 'ws.onJadeInk', fontSize: '12px', fontWeight: 'black' });
const letter = css({ display: 'flex', alignItems: 'center', width: '46px', height: '46px', paddingLeft: '3px', borderRadius: '8px', border: '1px solid token(colors.ws.line)', bg: 'ws.surfaceSoft', '& svg': { width: '19px', height: '19px' } });
const keys = css({ display: 'grid', gridTemplateColumns: 'auto 1fr', alignItems: 'center', columnGap: '18px', rowGap: '10px', margin: 0, '& dt': { display: 'flex', alignItems: 'center', gap: '4px', marginLeft: '-1px' }, '& dd': { margin: 0, fontWeight: 'bold' } });
const kbd = css({ minWidth: '32px', padding: '3px 9px', borderRadius: '9px', bg: 'ws.surfaceSoft', boxShadow: '0 2px 0 token(colors.ws.line)', fontFamily: 'inherit', fontSize: '14.5px', fontWeight: 'black', textAlign: 'center', whiteSpace: 'nowrap' });

function Arrow({ arrow, children }: { readonly arrow: ArrowDirection; readonly children: ReactNode }) {
  return (
    <p className={line}>
      <span className={cells} aria-hidden="true"><span className={clue}>{t('v2.aide.arrows.sample')}</span><span className={letter}><ArrowIcon arrow={arrow} /></span></span>
      {children}
    </p>
  );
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
          <TextSection heading={t('v2.aide.arrows.heading')}>
            <Arrow arrow="right">{t('v2.aide.arrows.right')}</Arrow>
            <Arrow arrow="right-down">{t('v2.aide.arrows.down')}</Arrow>
          </TextSection>
        </div>
        <div className={textCard}>
          <TextSection heading={t('v2.aide.fill.heading')}><p>{t('v2.aide.fill.body')}</p></TextSection>
          <TextSection heading={t('v2.aide.verify.heading')}><p>{t('v2.aide.verify.body')}</p></TextSection>
          <TextSection heading={t('v2.aide.validation.heading')}><p>{t('v2.aide.validation.body')}</p></TextSection>
        </div>
        <div className={textCard}>
          <TextSection heading={t('v2.aide.keyboard.heading')}>
            <dl className={keys}>
              <Key names={['←', '↑', '↓', '→']}>{t('v2.aide.keyboard.move')}</Key>
              <Key names={[t('v2.aide.kbd.espace')]}>{t('v2.aide.keyboard.turn')}</Key>
              <Key names={['Tab', t('v2.aide.kbd.entree')]}>{t('v2.aide.keyboard.next')}</Key>
              <Key names={[t('v2.aide.kbd.maj'), 'Tab']} together>{t('v2.aide.keyboard.previous')}</Key>
              <Key names={[t('v2.aide.kbd.retour')]}>{t('v2.aide.keyboard.erase')}</Key>
              <Key names={[t('v2.aide.kbd.suppr')]}>{t('v2.aide.keyboard.eraseInPlace')}</Key>
              <Key names={[t('v2.aide.kbd.echap')]}>{t('v2.aide.keyboard.leave')}</Key>
            </dl>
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
