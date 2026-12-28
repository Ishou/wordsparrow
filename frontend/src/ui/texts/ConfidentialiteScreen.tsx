import { t } from '@/ui/i18n';
import { EraseData } from '@/ui/player/EraseData';
import { TextPage, TextSection } from './TextPage';

export function ConfidentialiteScreen() {
  return (
    <TextPage path="/confidentialite" title={t('v2.confidentialite.title')} lede={t('v2.confidentialite.lede')} after={<EraseData />}>
      <TextSection heading={t('v2.confidentialite.collecte.heading')}>
        <p>
          {t('v2.confidentialite.collecte.p1.pre')}<strong>{t('v2.confidentialite.collecte.p1.strong')}</strong>{t('v2.confidentialite.collecte.p1.post')}
        </p>
        <ul>
          <li>{t('v2.confidentialite.collecte.pill.local')}</li>
          <li>{t('v2.confidentialite.collecte.pill.stats')}</li>
        </ul>
      </TextSection>

      <TextSection heading={t('v2.confidentialite.cookies.heading')}>
        <p>{t('v2.confidentialite.cookies.p1')}</p>
        <p>{t('v2.confidentialite.cookies.p2')}</p>
      </TextSection>

      <TextSection heading={t('v2.confidentialite.facturation.heading')}>
        <p>{t('v2.confidentialite.facturation.p1')}</p>
        <p>{t('v2.confidentialite.facturation.p2')}</p>
      </TextSection>

      <TextSection heading={t('v2.confidentialite.signalements.heading')}>
        <p>{t('v2.confidentialite.signalements.p1')}</p>
        <p>{t('v2.confidentialite.signalements.p2')}</p>
      </TextSection>

      <TextSection heading={t('v2.confidentialite.droits.heading')}>
        <p>
          {t('v2.confidentialite.droits.pre')}<strong>ISHO IT</strong>{t('v2.confidentialite.droits.mid')}
          <a href="mailto:contact@wordsparrow.io">contact@wordsparrow.io</a>
          {t('v2.confidentialite.droits.post')}
        </p>
      </TextSection>
    </TextPage>
  );
}
