import { t } from '@/ui/i18n';
import { TextPage, TextSection } from './TextPage';

export function AProposScreen() {
  return (
    <TextPage path="/a-propos" title={t('v2.apropos.title')} lede={t('v2.apropos.lede')}>
      <TextSection heading={t('v2.apropos.projet.heading')}>
        <p>
          {t('v2.apropos.projet.p1.pre')}<strong>Colin Auberger</strong>{t('v2.apropos.projet.p1.post')}
        </p>
        <p>{t('v2.apropos.projet.p2')}</p>
      </TextSection>

      <TextSection heading={t('v2.apropos.ia.heading')}>
        <p>{t('v2.apropos.ia.p1')}</p>
        <p>{t('v2.apropos.ia.p2')}</p>
        <p>{t('v2.apropos.ia.p3')}</p>
      </TextSection>

      <TextSection heading={t('v2.apropos.thanks.heading')}>
        <p>{t('v2.apropos.thanks.p1')}</p>
        <p>{t('v2.apropos.thanks.p2')}</p>
      </TextSection>

      <TextSection heading={t('v2.apropos.code.heading')}>
        <p>{t('v2.apropos.code.p1')}</p>
        <p>
          {t('v2.apropos.code.p2.pre')}
          <a href="/third-party-licenses.txt">
            {t('v2.apropos.code.p2.link')}
          </a>
          {t('v2.apropos.code.p2.post')}
        </p>
      </TextSection>

      <TextSection heading={t('v2.apropos.letters.heading')}>
        <p>{t('v2.apropos.letters.p1')}</p>
        <p>
          {t('v2.apropos.letters.p2.pre')}
          <a href="https://fonts.google.com/specimen/Rowdies" target="_blank" rel="noopener noreferrer">
            Rowdies
          </a>
          {', '}
          <a
           
            href="https://fonts.google.com/specimen/Fredoka"
            target="_blank"
            rel="noopener noreferrer"
          >
            Fredoka
          </a>
          {', '}
          <a
           
            href="https://fonts.google.com/specimen/Nunito"
            target="_blank"
            rel="noopener noreferrer"
          >
            Nunito
          </a>
          {t('v2.apropos.letters.p2.et')}
          <a
           
            href="https://fonts.google.com/specimen/Spline+Sans+Mono"
            target="_blank"
            rel="noopener noreferrer"
          >
            Spline Sans Mono
          </a>
          {t('v2.apropos.letters.p2.post')}
        </p>
        <p>
          {t('v2.apropos.letters.p3.pre')}
          <a href="https://fonts.google.com/specimen/Google+Sans+Flex" target="_blank" rel="noopener noreferrer">
            Google Sans Flex
          </a>
          {t('v2.apropos.letters.p3.post')}
        </p>
        <p>
          {t('v2.apropos.letters.p4.pre')}
          <a href="https://fonts.google.com/specimen/Rubik" target="_blank" rel="noopener noreferrer">
            Rubik
          </a>
          {t('v2.apropos.letters.p4.post')}
        </p>
      </TextSection>

      <TextSection heading={t('v2.apropos.langue.heading')}>
        <p>{t('v2.apropos.langue.p1')}</p>
        <p>
          {t('v2.apropos.langue.p2.pre')}
          <a
           
            href="https://grammalecte.net"
            target="_blank"
            rel="noopener noreferrer"
          >
            Grammalecte
          </a>
          {/* eslint-disable-next-line no-restricted-syntax -- proper noun, not translatable copy */}
          {t('v2.apropos.langue.p2.mid1')}<strong>Hunspell français</strong>{t('v2.apropos.langue.p2.mid2')}
          <a
           
            href="https://kaiko.getalp.org/about-dbnary/"
            target="_blank"
            rel="noopener noreferrer"
          >
            DBnary
          </a>
          {t('v2.apropos.langue.p2.mid3')}
          <a
           
            href="https://osf.io/db2w8"
            target="_blank"
            rel="noopener noreferrer"
          >
            {t('v2.apropos.langue.demonette')}
          </a>
          {t('v2.apropos.langue.p2.mid4')}
          <a
           
            href="https://creativecommons.org/licenses/by-sa/4.0/deed.fr"
            target="_blank"
            rel="noopener noreferrer"
          >
            CC BY-SA 4.0
          </a>
          {t('v2.apropos.langue.p2.post')}
        </p>
      </TextSection>
    </TextPage>
  );
}
